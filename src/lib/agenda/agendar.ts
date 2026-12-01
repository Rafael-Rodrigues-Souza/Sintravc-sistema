import { and, asc, eq, gt, gte, inArray, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";

import { registrarAtividade } from "@/lib/atividade";
import { banco, type Transacao } from "@/lib/db";
import { agendamento, pessoaAtendida, servico, servicoHorario, servicoResponsavel } from "@/lib/db/schema";
import { bahiaEmCampos } from "@/lib/datas";
import { lerParametro } from "@/lib/parametros";
import { exigir, pode, type QuemDaEquipe } from "@/lib/permissoes";
import { faixaDoBanco } from "@/lib/servicos/regras";

import { ESTADOS_DO_LIMITE, horariosDoDia, mesDoAtendimento, MOTIVO_EXCECAO_MAXIMO, ORIGENS_DA_EQUIPE, type OrigemDaEquipe } from "./regras";

export type Deps = { quem: QuemDaEquipe; agora?: () => Date };

export type EntradaAgendar = {
  servicoId: string;
  pessoaAtendidaId: string;
  /** O início escolhido na grade, em ISO (UTC). */
  inicio: string;
  origem: OrigemDaEquipe;
  /** Só quando o limite mensal pede (RN33): o motivo é obrigatório. */
  excecao?: { motivo: string };
};

export type CodigoErroAgenda = "dados" | "servico" | "pessoa" | "indisponivel" | "horario_invalido" | "lotado" | "ja_tem_ativo" | "limite" | "motivo";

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

const esquema = z.object({
  servicoId: z.string().uuid(),
  pessoaAtendidaId: z.string().uuid(),
  inicio: z.string().datetime({ offset: true }),
  origem: z.enum(ORIGENS_DA_EQUIPE),
  excecao: z.object({ motivo: z.string() }).optional(),
});

/** Lock da transação por uma chave de texto (RNF05). Sai sozinho no fim da transação. */
async function travar(tx: Transacao, chave: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${chave}, 0))`);
}

async function contar(tx: Transacao, ...condicoes: Parameters<typeof and>) {
  const [linha] = await tx
    .select({ total: sql<number>`count(*)::int` })
    .from(agendamento)
    .where(and(...condicoes));
  return linha?.total ?? 0;
}

/**
 * Marca um atendimento pela equipe, no balcão ou pelo telefone (E67, RF59, RF60). Tudo numa transação:
 * 1. travas, sempre nesta ordem: (pessoa atendida, serviço) e depois (serviço, início) (RNF05);
 * 2. o horário precisa estar na grade de hoje (RN24) e o serviço, disponível;
 * 3. capacidade: todo agendamento não cancelado no horário (RN36);
 * 4. 1 ativo por serviço: confirmado com início no futuro (RN25), sem exceção;
 * 5. limite mensal: confirmado, pendente de registro, concluído e faltou no mês da Bahia (RN26); estourado,
 *    só com a exceção e o motivo, por quem pode concedê-la (RN33);
 * 6. a Atividade, na mesma transação, com quem marcou, a origem, a pessoa, o serviço, o horário e a exceção.
 */
export async function agendar(entrada: EntradaAgendar, deps: Deps): Promise<{ id: string }> {
  const lido = esquema.safeParse(entrada);
  if (!lido.success) throw new ErroAgenda("dados", "Escolha de novo a pessoa, o serviço e o horário.");
  const pedido = lido.data;
  const inicio = new Date(pedido.inicio);
  const agora = (deps.agora ?? (() => new Date()))();

  // Permissão antes de abrir a transação: o ATD só marca nos seus serviços (RN56).
  const responsaveisIds = (
    await banco().select({ id: servicoResponsavel.pessoaId }).from(servicoResponsavel).where(eq(servicoResponsavel.servicoId, pedido.servicoId))
  ).map((r) => r.id);
  const recurso = { tipo: "agenda", servico: { responsaveisIds } } as const;
  exigir(deps.quem, "agendar_balcao", recurso);

  const [antecedenciaDias, ativosPermitidos] = await Promise.all([
    lerParametro("agendamento.antecedencia_maxima_dias"),
    lerParametro("agendamento.ativos_por_servico_por_pessoa"),
  ]);

  return banco().transaction(async (tx) => {
    await travar(tx, `agenda-pessoa:${pedido.pessoaAtendidaId}:${pedido.servicoId}`);
    await travar(tx, `agenda-horario:${pedido.servicoId}:${inicio.toISOString()}`);

    const [s] = await tx.select().from(servico).where(eq(servico.id, pedido.servicoId)).for("share");
    if (!s) throw new ErroAgenda("servico", "Este serviço não existe mais. Atualize a página.");
    if (s.indisponivel) throw new ErroAgenda("indisponivel", `${s.nome} está indisponível e não recebe agendamentos agora.`);

    const [pessoa] = await tx
      .select({ id: pessoaAtendida.id, nome: pessoaAtendida.nome, titularId: pessoaAtendida.titularId })
      .from(pessoaAtendida)
      .where(eq(pessoaAtendida.id, pedido.pessoaAtendidaId))
      .for("share");
    if (!pessoa) throw new ErroAgenda("pessoa", "Esta pessoa não está mais no cadastro. Busque de novo.");

    const faixas = (await tx.select().from(servicoHorario).where(eq(servicoHorario.servicoId, s.id)).orderBy(asc(servicoHorario.inicio))).map(faixaDoBanco);
    const grade = horariosDoDia({ faixas, duracaoMin: s.duracaoMin, dia: bahiaEmCampos(inicio).data, agora, antecedenciaDias });
    const horario = grade.find((h) => h.inicio.getTime() === inicio.getTime());
    if (!horario) throw new ErroAgenda("horario_invalido", "Este horário não está mais disponível. Escolha outro.");

    const ocupados = await contar(tx, eq(agendamento.servicoId, s.id), eq(agendamento.inicio, inicio), ne(agendamento.estado, "cancelado"));
    if (ocupados >= s.capacidade) throw new ErroAgenda("lotado", "Este horário acabou de lotar. Escolha outro.");

    const daPessoaNoServico = [eq(agendamento.pessoaAtendidaId, pessoa.id), eq(agendamento.servicoId, s.id)] as const;
    const ativos = await contar(tx, ...daPessoaNoServico, eq(agendamento.estado, "confirmado"), gt(agendamento.inicio, agora));
    if (ativos >= ativosPermitidos) {
      throw new ErroAgenda("ja_tem_ativo", `${pessoa.nome} já tem um horário marcado em ${s.nome}. Só dá para marcar outro depois desse.`);
    }

    let excecaoLimite = false;
    let motivoExcecao: string | null = null;
    if (s.limiteMensal !== null) {
      const mes = mesDoAtendimento(inicio);
      const usados = await contar(
        tx,
        ...daPessoaNoServico,
        inArray(agendamento.estado, [...ESTADOS_DO_LIMITE]),
        gte(agendamento.inicio, mes.inicio),
        lt(agendamento.inicio, mes.fim),
      );
      if (usados >= s.limiteMensal) {
        if (!pedido.excecao) {
          throw new ErroAgenda("limite", `${pessoa.nome} já usou ${usados} de ${s.limiteMensal} neste mês em ${s.nome}. Para marcar, conceda a exceção com o motivo.`, true);
        }
        exigir(deps.quem, "conceder_excecao", recurso);
        const motivo = pedido.excecao.motivo.replace(/\s+/g, " ").trim();
        if (motivo === "" || motivo.length > MOTIVO_EXCECAO_MAXIMO) {
          throw new ErroAgenda("motivo", `Escreva o motivo da exceção (até ${MOTIVO_EXCECAO_MAXIMO} letras).`, true);
        }
        excecaoLimite = true;
        motivoExcecao = motivo;
      }
    }

    const [novo] = await tx
      .insert(agendamento)
      .values({
        servicoId: s.id,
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
      alvo: { tipo: "agendamento", id: novo!.id, rotulo: `${pessoa.nome} · ${s.nome}` },
      detalhe: {
        origem: pedido.origem,
        pessoa_atendida_id: pessoa.id,
        pessoa_atendida: pessoa.nome,
        ...(pessoa.titularId ? { titular_id: pessoa.titularId } : {}),
        servico_id: s.id,
        servico: s.nome,
        inicio: horario.inicio.toISOString(),
        fim: horario.fim.toISOString(),
        excecao_limite: excecaoLimite,
      },
      motivo: motivoExcecao ?? undefined,
    });
    return { id: novo!.id };
  });
}

/** Se `quem` pode marcar neste serviço (a tela usa para listar; o servidor confere de novo em `agendar`). */
export const podeMarcarNo = (quem: QuemDaEquipe, responsaveisIds: string[]) => pode(quem, "agendar_balcao", { tipo: "agenda", servico: { responsaveisIds } });
