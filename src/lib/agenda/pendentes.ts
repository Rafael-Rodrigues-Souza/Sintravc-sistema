import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";

import { registrarAtividade } from "@/lib/atividade";
import { banco } from "@/lib/db";
import { agendamento, notificacaoEquipe, pessoaAtendida, pessoaEquipe, servico, servicoResponsavel } from "@/lib/db/schema";
import { PERFIS, pode, type QuemDaEquipe } from "@/lib/permissoes";

import { detalheDoAtendimento, responsaveisPorServico, rotuloDoAtendimento } from "./atendimento";
import { hojeNaBahia } from "./regras";

const plural = (n: number) => (n === 1 ? "1 atendimento" : `${n} atendimentos`);
const LINK = "/painel/agenda?pendentes=1";

/** Os perfis que recebem o resumo diário, lidos da matriz (ADM geral e ADM Atendimento). */
const PERFIS_DO_RESUMO = PERFIS.filter((perfil) => pode({ tipo: "equipe", id: "", perfil }, "receber_resumo_pendentes", { tipo: "agenda" }));

/** "Salão (2), Passe Livre (1)": cada serviço com quantos pendentes tem. */
const listaDeServicos = (servicos: { nome: string; total: number }[]) => servicos.map((s) => `${s.nome} (${s.total})`).join(", ");

/**
 * T12 (RN30, E16, E68): todo confirmado que já terminou vira Pendente de registro, com a Atividade do sistema.
 * Pega todos os vencidos, então o dia em que a tarefa não rodou é recuperado na próxima vez.
 * Na mesma transação, manda os avisos do dia, com chave única por dia e destinatário (rodar duas vezes não
 * repete), sem e-mail:
 * - a cada responsável ativo dos serviços com pendentes novos, um aviso só, juntando os serviços dele;
 * - a cada ADM geral e ADM Atendimento ativo (E65), o resumo, em todo dia com pendência em aberto, mesmo antiga.
 */
export async function marcarPendentes(deps: { agora?: Date } = {}): Promise<{ marcados: number }> {
  const agora = deps.agora ?? new Date();
  const dia = hojeNaBahia(agora);

  return banco().transaction(async (tx) => {
    const marcados = await tx
      .update(agendamento)
      .set({ estado: "pendente_registro" })
      .where(and(eq(agendamento.estado, "confirmado"), lte(agendamento.fim, agora)))
      .returning({ id: agendamento.id, servicoId: agendamento.servicoId, pessoaId: agendamento.pessoaAtendidaId, inicio: agendamento.inicio });

    // Atividade em ordem de horário (o id da Atividade, uuidv7, segue a ordem de gravação).
    marcados.sort((a, b) => a.inicio.getTime() - b.inicio.getTime() || a.id.localeCompare(b.id));
    const [servicos, pessoas] = await Promise.all([
      tx.select({ id: servico.id, nome: servico.nome }).from(servico),
      marcados.length
        ? tx
            .select({ id: pessoaAtendida.id, nome: pessoaAtendida.nome })
            .from(pessoaAtendida)
            .where(inArray(pessoaAtendida.id, [...new Set(marcados.map((m) => m.pessoaId))]))
        : Promise.resolve([]),
    ]);
    const nomeDoServico = new Map(servicos.map((s) => [s.id, s.nome]));
    const nomeDaPessoa = new Map(pessoas.map((p) => [p.id, p.nome]));
    for (const m of marcados) {
      const atendimento = {
        pessoa: { id: m.pessoaId, nome: nomeDaPessoa.get(m.pessoaId) ?? "" },
        servico: { id: m.servicoId, nome: nomeDoServico.get(m.servicoId) ?? "" },
        linha: { inicio: m.inicio },
      };
      await registrarAtividade(tx, {
        ator: { tipo: "sistema" },
        acao: "agendamento.pendente",
        area: "agenda",
        alvo: { tipo: "agendamento", id: m.id, rotulo: rotuloDoAtendimento(atendimento) },
        detalhe: { ...detalheDoAtendimento(atendimento), de: "confirmado", para: "pendente_registro" },
      });
    }

    // Quantos pendentes cada serviço tem agora (os de hoje e os que ficaram de antes), por nome.
    const abertos = (
      await tx
        .select({ servicoId: agendamento.servicoId, total: sql<number>`count(*)::int` })
        .from(agendamento)
        .where(eq(agendamento.estado, "pendente_registro"))
        .groupBy(agendamento.servicoId)
    )
      .map((a) => ({ ...a, nome: nomeDoServico.get(a.servicoId) ?? "" }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.servicoId.localeCompare(b.servicoId));
    if (abertos.length === 0) return { marcados: marcados.length };
    const totalGeral = abertos.reduce((soma, a) => soma + a.total, 0);

    // Responsáveis ativos dos serviços com pendentes novos: um aviso por pessoa, com os serviços dela.
    const comNovos = new Set(marcados.map((m) => m.servicoId));
    const responsaveis = comNovos.size
      ? await tx
          .select({ servicoId: servicoResponsavel.servicoId, pessoaId: servicoResponsavel.pessoaId })
          .from(servicoResponsavel)
          .innerJoin(pessoaEquipe, eq(pessoaEquipe.id, servicoResponsavel.pessoaId))
          .where(and(inArray(servicoResponsavel.servicoId, [...comNovos]), eq(pessoaEquipe.situacao, "ativa")))
          .orderBy(asc(servicoResponsavel.pessoaId), asc(servicoResponsavel.servicoId))
      : [];
    const servicosDe = new Map<string, Set<string>>();
    for (const r of responsaveis) servicosDe.set(r.pessoaId, (servicosDe.get(r.pessoaId) ?? new Set()).add(r.servicoId));
    const adms = await tx
      .select({ id: pessoaEquipe.id })
      .from(pessoaEquipe)
      .where(and(inArray(pessoaEquipe.perfil, PERFIS_DO_RESUMO), eq(pessoaEquipe.situacao, "ativa")))
      .orderBy(asc(pessoaEquipe.id));

    const avisos = [
      ...[...servicosDe].map(([pessoaId, ids]) => {
        const seus = abertos.filter((a) => ids.has(a.servicoId));
        const total = seus.reduce((soma, a) => soma + a.total, 0);
        return {
          pessoaId,
          tipo: "agenda.presenca_pendente" as const,
          texto: `${plural(total)} com presença pendente: ${listaDeServicos(seus)}. Registre Atendido ou Faltou.`,
          link: LINK,
          chave: `agenda.pendente:${dia}:${pessoaId}`,
        };
      }),
      ...adms.map((a) => ({
        pessoaId: a.id,
        tipo: "agenda.presenca_pendente_resumo" as const,
        texto: `Resumo do dia: ${plural(totalGeral)} com presença pendente na agenda: ${listaDeServicos(abertos)}.`,
        link: LINK,
        chave: `agenda.pendente:${dia}:resumo:${a.id}`,
      })),
    ];
    if (avisos.length) await tx.insert(notificacaoEquipe).values(avisos).onConflictDoNothing();
    return { marcados: marcados.length };
  });
}

/** Os serviços em que `quem` registra presença (o ATD, só os seus; os ADMs do atendimento, todos). */
async function servicosDaPresenca(quem: QuemDaEquipe): Promise<string[]> {
  if (!pode(quem, "ver", { tipo: "agenda" })) return [];
  const [linhas, responsaveis] = await Promise.all([banco().select({ id: servico.id }).from(servico), banco().select().from(servicoResponsavel)]);
  const responsaveisDo = responsaveisPorServico(responsaveis);
  return linhas.filter((s) => pode(quem, "registrar_presenca", { tipo: "agenda", servico: { responsaveisIds: responsaveisDo(s.id) } })).map((s) => s.id);
}

export type PendenteDaLista = { id: string; inicio: string; pessoa: string; servico: string; servicoId: string };

/** Os atendimentos com presença pendente que `quem` pode resolver, do mais antigo ao mais novo (a faixa da agenda). */
export async function listarPendentes(deps: { quem: QuemDaEquipe }): Promise<PendenteDaLista[]> {
  const ids = await servicosDaPresenca(deps.quem);
  if (ids.length === 0) return [];
  const linhas = await banco()
    .select({ id: agendamento.id, inicio: agendamento.inicio, pessoa: pessoaAtendida.nome, servico: servico.nome, servicoId: servico.id })
    .from(agendamento)
    .innerJoin(pessoaAtendida, eq(pessoaAtendida.id, agendamento.pessoaAtendidaId))
    .innerJoin(servico, eq(servico.id, agendamento.servicoId))
    .where(and(eq(agendamento.estado, "pendente_registro"), inArray(agendamento.servicoId, ids)))
    .orderBy(asc(agendamento.inicio), asc(agendamento.id));
  return linhas.map((l) => ({ ...l, inicio: l.inicio.toISOString() }));
}

/** Quantos atendimentos com presença pendente `quem` pode resolver. */
export async function contarPendentes(deps: { quem: QuemDaEquipe }): Promise<number> {
  const ids = await servicosDaPresenca(deps.quem);
  if (ids.length === 0) return 0;
  const [linha] = await banco()
    .select({ total: sql<number>`count(*)::int` })
    .from(agendamento)
    .where(and(eq(agendamento.estado, "pendente_registro"), inArray(agendamento.servicoId, ids)));
  return linha?.total ?? 0;
}
