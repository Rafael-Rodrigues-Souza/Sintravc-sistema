import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { registrarAtividade } from "@/lib/atividade";
import { banco, type Transacao } from "@/lib/db";
import { agendamento, pessoaAtendida, servico, servicoHorario, servicoResponsavel } from "@/lib/db/schema";
import { bahiaEmCampos, dataNaBahia } from "@/lib/datas";
import { lerParametro } from "@/lib/parametros";
import { exigir, pode, type QuemDaEquipe } from "@/lib/permissoes";
import { faixaDoBanco } from "@/lib/servicos/regras";

import { agoraDe, bloqueioDoHorario, bloqueiosNoPeriodo, ocupacaoDosHorarios, usoDaPessoa } from "./contagens";
import { horariosDoDia, MOTIVO_EXCECAO_MAXIMO, ORIGENS_DA_EQUIPE } from "./regras";

export type Deps = { quem: QuemDaEquipe; agora?: () => Date };


export type CodigoErroAgenda =
  | "dados"
  | "servico"
  | "pessoa"
  | "indisponivel"
  | "horario_invalido"
  | "lotado"
  | "ja_tem_ativo"
  | "limite"
  | "motivo"
  /** Pessoa suspensa por faltas (RN31, E68): só com a exceção do ADM geral ou do ADM Atendimento. */
  | "suspensa"
  /** O agendamento não existe mais (E68). */
  | "agendamento"
  /** A ação não vale no estado atual do agendamento (ex.: cancelar um concluído, E68). */
  | "estado"
  /** Presença antes do horário do atendimento (E68). */
  | "cedo"
  /** O horário está bloqueado (RN35, E68). */
  | "bloqueado";

/** Recusa com uma frase para a tela e um código para ela reagir (ex.: abrir o campo de motivo no `limite`). */
export class ErroAgenda extends Error {
  constructor(
    readonly codigo: CodigoErroAgenda,
    message: string,
    readonly precisaExcecao = false,
  ) {
    super(message);
    this.name = "ErroAgenda";
  }
}

/**
 * O pedido de marcar, como chega da tela (a server action usa este mesmo formato). O motivo tem um teto
 * folgado aqui; o limite de verdade (`MOTIVO_EXCECAO_MAXIMO`) é conferido depois de limpar os espaços.
 */
export const esquemaDoPedido = z.object({
  servicoId: z.uuid(),
  pessoaAtendidaId: z.uuid(),
  inicio: z.iso.datetime({ offset: true }),
  origem: z.enum(ORIGENS_DA_EQUIPE),
  excecao: z.object({ motivo: z.string().max(2000) }).optional(),
  /** Marcar para quem está suspenso por faltas: só ADM geral e ADM Atendimento, com motivo (E68). */
  excecaoSuspensao: z.object({ motivo: z.string().max(2000) }).optional(),
});

export type EntradaAgendar = z.infer<typeof esquemaDoPedido>;

/** Lock da transação por uma chave de texto (RNF05). Sai sozinho no fim da transação. */
export async function travar(tx: Transacao, chave: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${chave}, 0))`);
}

/**
 * O mesmo lock, compartilhado: vários `agendar` e `remarcar` no serviço andam juntos, mas esperam o bloqueio de
 * horário (que pega o exclusivo) terminar (E68).
 */
export async function travarCompartilhado(tx: Transacao, chave: string) {
  await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtextextended(${chave}, 0))`);
}

/** O lock do serviço contra o bloqueio de horário (E68). Vem sempre antes dos locks do E67. */
export const chaveDoBloqueio = (servicoId: string) => `agenda-bloqueio:${servicoId}`;

/** Recusa o horário coberto por um bloqueio (RN35, E68). */
export async function recusarSeBloqueado(tx: Transacao, servicoId: string, horario: { inicio: Date; fim: Date }) {
  const dia = bahiaEmCampos(horario.inicio).data;
  const coberto = bloqueioDoHorario(await bloqueiosNoPeriodo(tx, [servicoId], dia, dia), servicoId, horario);
  if (coberto) throw new ErroAgenda("bloqueado", `Este horário está bloqueado: ${coberto.motivo}. Escolha outro.`);
}

/** O motivo sem espaços sobrando; recusa vazio ou longo demais (até `MOTIVO_EXCECAO_MAXIMO` letras). */
export function motivoLimpo(motivo: string | undefined, frase: string, precisaExcecao = false): string {
  const limpo = (motivo ?? "").replace(/\s+/g, " ").trim();
  if (limpo === "" || limpo.length > MOTIVO_EXCECAO_MAXIMO) throw new ErroAgenda("motivo", `${frase} (até ${MOTIVO_EXCECAO_MAXIMO} letras).`, precisaExcecao);
  return limpo;
}

/**
 * Marca um atendimento pela equipe, no balcão ou pelo telefone (E67, RF59, RF60). Tudo numa transação:
 * 1. travas, sempre nesta ordem: o serviço contra o bloqueio (compartilhado, E68), (pessoa atendida, serviço) e
 *    depois (serviço, início) (RNF05);
 * 2. a permissão, com os responsáveis lidos já com o serviço travado: quem tirou alguém de responsável
 *    agora há pouco é respeitado (RN56);
 * 3. o horário precisa estar na grade de hoje (RN24), sem bloqueio (RN35), e o serviço, disponível;
 * 4. capacidade: todo agendamento não cancelado no horário (RN36);
 * 5. 1 ativo por serviço: confirmado com início no futuro (RN25), sem exceção;
 * 6. suspensão por faltas (RN31, E68): só com a exceção do ADM geral ou do ADM Atendimento, com motivo;
 * 6a. limite mensal: confirmado, pendente de registro, concluído e faltou no mês da Bahia (RN26); estourado,
 *    só com a exceção e o motivo, por quem pode concedê-la (RN33);
 * 7. a Atividade, na mesma transação, com quem marcou, a origem, a pessoa, o serviço, o horário e a exceção.
 */
export async function agendar(entrada: EntradaAgendar, deps: Deps): Promise<{ id: string }> {
  const lido = esquemaDoPedido.safeParse(entrada);
  if (!lido.success) throw new ErroAgenda("dados", "Escolha de novo a pessoa, o serviço e o horário.");
  const pedido = lido.data;
  const inicio = new Date(pedido.inicio);
  const agora = agoraDe(deps);
  // Recusa cedo quem nunca marca (COM, ADM_COM); o responsável é conferido de novo na transação.
  exigir(deps.quem, "ver", { tipo: "agenda" });

  const [antecedenciaDias, ativosPermitidos] = await Promise.all([
    lerParametro("agendamento.antecedencia_maxima_dias"),
    lerParametro("agendamento.ativos_por_servico_por_pessoa"),
  ]);

  return banco().transaction(async (tx) => {
    await travarCompartilhado(tx, chaveDoBloqueio(pedido.servicoId));
    await travar(tx, `agenda-pessoa:${pedido.pessoaAtendidaId}:${pedido.servicoId}`);
    await travar(tx, `agenda-horario:${pedido.servicoId}:${inicio.toISOString()}`);

    // FOR SHARE espera quem está salvando o serviço (salvarServico trava FOR UPDATE).
    const [servicoEscolhido] = await tx.select().from(servico).where(eq(servico.id, pedido.servicoId)).for("share");
    if (!servicoEscolhido) throw new ErroAgenda("servico", "Este serviço não existe mais. Atualize a página.");
    const responsaveisIds = (await tx.select({ id: servicoResponsavel.pessoaId }).from(servicoResponsavel).where(eq(servicoResponsavel.servicoId, servicoEscolhido.id))).map(
      (r) => r.id,
    );
    const recurso = { tipo: "agenda", servico: { responsaveisIds } } as const;
    exigir(deps.quem, "agendar_balcao", recurso);
    if (servicoEscolhido.indisponivel) throw new ErroAgenda("indisponivel", `${servicoEscolhido.nome} está indisponível e não recebe agendamentos agora.`);

    const [pessoa] = await tx
      .select({ id: pessoaAtendida.id, nome: pessoaAtendida.nome, titularId: pessoaAtendida.titularId })
      .from(pessoaAtendida)
      .where(eq(pessoaAtendida.id, pedido.pessoaAtendidaId))
      .for("share");
    if (!pessoa) throw new ErroAgenda("pessoa", "Esta pessoa não está mais no cadastro. Busque de novo.");

    const faixas = (await tx.select().from(servicoHorario).where(eq(servicoHorario.servicoId, servicoEscolhido.id)).orderBy(asc(servicoHorario.inicio))).map(faixaDoBanco);
    const grade = horariosDoDia({ faixas, duracaoMin: servicoEscolhido.duracaoMin, dia: bahiaEmCampos(inicio).data, agora, antecedenciaDias });
    const horario = grade.find((h) => h.inicio.getTime() === inicio.getTime());
    if (!horario) throw new ErroAgenda("horario_invalido", "Este horário não está mais disponível. Escolha outro.");
    await recusarSeBloqueado(tx, servicoEscolhido.id, horario);

    const ocupados = (await ocupacaoDosHorarios(tx, servicoEscolhido.id, [horario.inicio])).get(horario.inicio.getTime()) ?? 0;
    if (ocupados >= servicoEscolhido.capacidade) throw new ErroAgenda("lotado", "Este horário acabou de lotar. Escolha outro.");

    const uso = await usoDaPessoa(tx, { pessoaAtendidaId: pessoa.id, servico: servicoEscolhido, inicio: horario.inicio, agora, ativosPermitidos });
    if (uso.ativoEm) {
      throw new ErroAgenda("ja_tem_ativo", `${pessoa.nome} já tem um horário marcado em ${servicoEscolhido.nome}. Só dá para marcar outro depois desse.`);
    }

    // Suspensão por faltas (RN31, E68): só ADM geral e ADM Atendimento marcam, com motivo.
    let motivoSuspensao: string | null = null;
    if (uso.suspensaAte) {
      const ate = dataNaBahia(new Date(uso.suspensaAte));
      if (!pedido.excecaoSuspensao) {
        const quemPode = pode(deps.quem, "excecao_suspensao", recurso) ? "Para marcar, escreva o motivo da exceção." : "Só o Administrador geral ou o ADM Atendimento pode marcar.";
        throw new ErroAgenda("suspensa", `${pessoa.nome} está suspensa por faltas até ${ate}. ${quemPode}`);
      }
      exigir(deps.quem, "excecao_suspensao", recurso);
      motivoSuspensao = motivoLimpo(pedido.excecaoSuspensao.motivo, "Escreva o motivo para marcar durante a suspensão");
    }

    let excecaoLimite = false;
    let motivoExcecao: string | null = null;
    if (uso.limiteAtingido) {
      if (!pedido.excecao) {
        throw new ErroAgenda(
          "limite",
          `${pessoa.nome} já usou ${uso.usadosNoMes} de ${uso.limiteMensal} neste mês em ${servicoEscolhido.nome}. Para marcar, conceda a exceção com o motivo.`,
          true,
        );
      }
      exigir(deps.quem, "conceder_excecao", recurso);
      excecaoLimite = true;
      motivoExcecao = motivoLimpo(pedido.excecao.motivo, "Escreva o motivo da exceção", true);
    }

    const [novo] = await tx
      .insert(agendamento)
      .values({
        servicoId: servicoEscolhido.id,
        pessoaAtendidaId: pessoa.id,
        inicio: horario.inicio,
        fim: horario.fim,
        estado: "confirmado",
        origem: pedido.origem,
        criadoPor: deps.quem.id,
        excecaoLimite,
        motivoExcecao,
      })
      .returning({ id: agendamento.id });

    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: deps.quem.id },
      acao: "agendamento.criar",
      area: "agenda",
      alvo: { tipo: "agendamento", id: novo!.id, rotulo: `${pessoa.nome} · ${servicoEscolhido.nome}` },
      detalhe: {
        origem: pedido.origem,
        pessoa_atendida_id: pessoa.id,
        pessoa_atendida: pessoa.nome,
        ...(pessoa.titularId ? { dependente_de: pessoa.titularId } : {}),
        servico_id: servicoEscolhido.id,
        servico: servicoEscolhido.nome,
        inicio: horario.inicio.toISOString(),
        fim: horario.fim.toISOString(),
        excecao_limite: excecaoLimite,
        ...(motivoSuspensao ? { excecao_suspensao: true, motivo_excecao_suspensao: motivoSuspensao } : {}),
      },
      motivo: motivoExcecao ?? undefined,
    });
    return { id: novo!.id };
  });
}
