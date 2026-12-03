import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";

import { registrarAtividade } from "@/lib/atividade";
import { banco } from "@/lib/db";
import { agendamento, notificacaoEquipe, pessoaAtendida, pessoaEquipe, servico, servicoResponsavel } from "@/lib/db/schema";
import { pode, type QuemDaEquipe } from "@/lib/permissoes";

import { hojeNaBahia } from "./regras";

const plural = (n: number) => (n === 1 ? "1 atendimento" : `${n} atendimentos`);

/**
 * T12 (RN30, E16, E68): todo confirmado que já terminou vira Pendente de registro, com a Atividade do sistema.
 * Pega todos os vencidos, então o dia em que a tarefa não rodou é recuperado na próxima vez.
 * Na mesma transação, avisa cada responsável ativo das pendências dos seus serviços e manda um resumo a cada
 * ADM geral e ADM Atendimento ativo (E65). A chave da notificação (dia, serviço, destinatário) impede repetir
 * o aviso se a tarefa rodar duas vezes no dia. Sem e-mail.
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
    if (marcados.length === 0) return { marcados: 0 };

    // Atividade em ordem de horário (o id da Atividade, uuidv7, segue a ordem de gravação).
    marcados.sort((a, b) => a.inicio.getTime() - b.inicio.getTime() || a.id.localeCompare(b.id));
    const servicoIds = [...new Set(marcados.map((m) => m.servicoId))];
    const [nomesDosServicos, nomesDasPessoas] = await Promise.all([
      tx.select({ id: servico.id, nome: servico.nome }).from(servico).where(inArray(servico.id, servicoIds)),
      tx
        .select({ id: pessoaAtendida.id, nome: pessoaAtendida.nome })
        .from(pessoaAtendida)
        .where(inArray(pessoaAtendida.id, [...new Set(marcados.map((m) => m.pessoaId))])),
    ]);
    const nomeDoServico = new Map(nomesDosServicos.map((s) => [s.id, s.nome]));
    const nomeDaPessoa = new Map(nomesDasPessoas.map((p) => [p.id, p.nome]));
    for (const m of marcados) {
      await registrarAtividade(tx, {
        ator: { tipo: "sistema" },
        acao: "agendamento.pendente",
        area: "agenda",
        alvo: { tipo: "agendamento", id: m.id, rotulo: `${nomeDaPessoa.get(m.pessoaId)} · ${nomeDoServico.get(m.servicoId)}` },
        detalhe: { servico_id: m.servicoId, servico: nomeDoServico.get(m.servicoId), pessoa_atendida_id: m.pessoaId, inicio: m.inicio.toISOString(), de: "confirmado", para: "pendente_registro" },
      });
    }

    // Quantos pendentes cada serviço tem agora (os de hoje e os que ficaram de antes).
    const porServico = await tx
      .select({ servicoId: agendamento.servicoId, total: sql<number>`count(*)::int` })
      .from(agendamento)
      .where(and(eq(agendamento.estado, "pendente_registro"), inArray(agendamento.servicoId, servicoIds)))
      .groupBy(agendamento.servicoId);
    const [{ totalGeral } = { totalGeral: 0 }] = await tx
      .select({ totalGeral: sql<number>`count(*)::int` })
      .from(agendamento)
      .where(eq(agendamento.estado, "pendente_registro"));

    const responsaveis = await tx
      .select({ servicoId: servicoResponsavel.servicoId, pessoaId: servicoResponsavel.pessoaId })
      .from(servicoResponsavel)
      .innerJoin(pessoaEquipe, eq(pessoaEquipe.id, servicoResponsavel.pessoaId))
      .where(and(inArray(servicoResponsavel.servicoId, servicoIds), eq(pessoaEquipe.situacao, "ativa")))
      .orderBy(asc(servicoResponsavel.servicoId), asc(servicoResponsavel.pessoaId));
    const adms = await tx
      .select({ id: pessoaEquipe.id })
      .from(pessoaEquipe)
      .where(and(inArray(pessoaEquipe.perfil, ["ADM", "ADM_ATD"]), eq(pessoaEquipe.situacao, "ativa")))
      .orderBy(asc(pessoaEquipe.id));

    const avisos = [
      ...responsaveis.map((r) => {
        const total = porServico.find((p) => p.servicoId === r.servicoId)?.total ?? 0;
        return {
          pessoaId: r.pessoaId,
          tipo: "agenda.presenca_pendente",
          texto: `${plural(total)} de ${nomeDoServico.get(r.servicoId)} com presença pendente. Registre Atendido ou Faltou.`,
          link: "/painel/agenda?pendentes=1",
          chave: `agenda.pendente:${dia}:${r.servicoId}:${r.pessoaId}`,
        };
      }),
      ...adms.map((a) => ({
        pessoaId: a.id,
        tipo: "agenda.presenca_pendente_resumo",
        texto: `Resumo do dia: ${plural(totalGeral)} com presença pendente na agenda.`,
        link: "/painel/agenda?pendentes=1",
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
  return linhas
    .filter((s) => pode(quem, "registrar_presenca", { tipo: "agenda", servico: { responsaveisIds: responsaveis.filter((r) => r.servicoId === s.id).map((r) => r.pessoaId) } }))
    .map((s) => s.id);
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
