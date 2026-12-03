import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, lte, ne, sql } from "drizzle-orm";

import type { Banco, Transacao } from "@/lib/db";
import { agendamento, bloqueio, bloqueioServico, suspensao } from "@/lib/db/schema";

import { bloqueioCobre, ESTADOS_DO_LIMITE, mesDoAtendimento, type Horario, type PeriodoBloqueado } from "./regras";

/**
 * As contas da agenda (E67) num lugar só: `agendar()` usa dentro da transação e a tela usa para mostrar os
 * horários e o aviso de uso. Assim a tela nunca mostra livre o que o servidor recusa.
 */

type Leitor = Banco | Transacao;

/** O “agora” das regras: injetado nos testes, o relógio de verdade no resto. */
export const agoraDe = (deps: { agora?: () => Date }): Date => deps.agora?.() ?? new Date();

/**
 * Quantos lugares cada horário já tem ocupados (RN36): todo agendamento não cancelado naquele início.
 * A chave é o instante em milissegundos.
 */
export async function ocupacaoDosHorarios(db: Leitor, servicoId: string, inicios: Date[]): Promise<Map<number, number>> {
  if (inicios.length === 0) return new Map();
  const linhas = await db
    .select({ inicio: agendamento.inicio, total: sql<number>`count(*)::int` })
    .from(agendamento)
    .where(and(eq(agendamento.servicoId, servicoId), ne(agendamento.estado, "cancelado"), inArray(agendamento.inicio, inicios)))
    .groupBy(agendamento.inicio);
  return new Map(linhas.map((l) => [l.inicio.getTime(), l.total]));
}

export type UsoDaPessoa = {
  /** O próximo confirmado no serviço, quando a pessoa já tem os ativos permitidos (RN25): não dá para marcar outro. */
  ativoEm: string | null;
  /** Quantos contam no limite no mês do atendimento (RN26). */
  usadosNoMes: number;
  limiteMensal: number | null;
  /** O limite do mês já foi atingido: só com a exceção e o motivo (RN33). */
  limiteAtingido: boolean;
  /** Até quando a pessoa está suspensa por faltas (RN31, E68), ou null. */
  suspensaAte: string | null;
};

/**
 * A suspensão que vale agora para a pessoa (RN31, E68): começou, não terminou e não foi encerrada antes.
 * Havendo mais de uma (não deveria), a que termina por último.
 */
export async function suspensaoAtiva(db: Leitor, pessoaAtendidaId: string, agora: Date) {
  const [linha] = await db
    .select()
    .from(suspensao)
    .where(and(eq(suspensao.pessoaAtendidaId, pessoaAtendidaId), isNull(suspensao.encerradaEm), lte(suspensao.inicio, agora), gt(suspensao.fim, agora)))
    .orderBy(desc(suspensao.fim), desc(suspensao.id))
    .limit(1);
  return linha ?? null;
}

/**
 * O uso de uma pessoa num serviço:
 * - ativo (RN25) é só confirmado com início no futuro; concluído, faltou e pendente de registro não contam;
 * - o limite (RN26) conta confirmado, pendente de registro, concluído e faltou no mês da Bahia do atendimento;
 * - a suspensão por faltas (RN31, E68) vale para qualquer serviço.
 */
export async function usoDaPessoa(
  db: Leitor,
  {
    pessoaAtendidaId,
    servico,
    inicio,
    agora,
    ativosPermitidos,
  }: { pessoaAtendidaId: string; servico: { id: string; limiteMensal: number | null }; inicio: Date; agora: Date; ativosPermitidos: number },
): Promise<UsoDaPessoa> {
  const daPessoa = and(eq(agendamento.pessoaAtendidaId, pessoaAtendidaId), eq(agendamento.servicoId, servico.id));
  const mes = mesDoAtendimento(inicio);
  const [ativos, [noMes], suspensa] = await Promise.all([
    db
      .select({ inicio: agendamento.inicio })
      .from(agendamento)
      .where(and(daPessoa, eq(agendamento.estado, "confirmado"), gt(agendamento.inicio, agora)))
      .orderBy(asc(agendamento.inicio), asc(agendamento.id)),
    servico.limiteMensal === null
      ? [{ total: 0 }]
      : db
          .select({ total: sql<number>`count(*)::int` })
          .from(agendamento)
          .where(and(daPessoa, inArray(agendamento.estado, [...ESTADOS_DO_LIMITE]), gte(agendamento.inicio, mes.inicio), lt(agendamento.inicio, mes.fim))),
    suspensaoAtiva(db, pessoaAtendidaId, agora),
  ]);
  const usadosNoMes = noMes?.total ?? 0;
  return {
    ativoEm: ativos.length >= ativosPermitidos ? (ativos[0]?.inicio.toISOString() ?? null) : null,
    usadosNoMes,
    limiteMensal: servico.limiteMensal,
    limiteAtingido: servico.limiteMensal !== null && usadosNoMes >= servico.limiteMensal,
    suspensaAte: suspensa?.fim.toISOString() ?? null,
  };
}

export type BloqueioDoServico = PeriodoBloqueado & { id: string; servicoId: string; motivo: string };

/**
 * Os bloqueios que valem (não removidos) nos serviços e que encostam nos dias de `de` a `ate` (RN35, E68).
 * A grade, os horários livres, `agendar` e `remarcar` leem daqui.
 */
export async function bloqueiosNoPeriodo(db: Leitor, servicoIds: readonly string[], de: string, ate: string): Promise<BloqueioDoServico[]> {
  if (servicoIds.length === 0) return [];
  const linhas = await db
    .select({
      id: bloqueio.id,
      servicoId: bloqueioServico.servicoId,
      de: bloqueio.de,
      ate: bloqueio.ate,
      diaInteiro: bloqueio.diaInteiro,
      faixaInicio: bloqueio.faixaInicio,
      faixaFim: bloqueio.faixaFim,
      motivo: bloqueio.motivo,
    })
    .from(bloqueio)
    .innerJoin(bloqueioServico, eq(bloqueioServico.bloqueioId, bloqueio.id))
    .where(and(inArray(bloqueioServico.servicoId, [...servicoIds]), isNull(bloqueio.removidoEm), lte(bloqueio.de, ate), gte(bloqueio.ate, de)))
    .orderBy(asc(bloqueio.de), asc(bloqueio.id));
  return linhas;
}

/** O primeiro bloqueio do serviço que cobre o horário, ou null. */
export function bloqueioDoHorario(bloqueios: readonly BloqueioDoServico[], servicoId: string, horario: Horario): BloqueioDoServico | null {
  return bloqueios.find((b) => b.servicoId === servicoId && bloqueioCobre(b, horario)) ?? null;
}
