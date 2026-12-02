import { and, asc, eq, gt, gte, inArray, lt, ne, sql } from "drizzle-orm";

import type { Banco, Transacao } from "@/lib/db";
import { agendamento } from "@/lib/db/schema";

import { ESTADOS_DO_LIMITE, mesDoAtendimento } from "./regras";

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
};

/**
 * O uso de uma pessoa num serviço:
 * - ativo (RN25) é só confirmado com início no futuro; concluído, faltou e pendente de registro não contam;
 * - o limite (RN26) conta confirmado, pendente de registro, concluído e faltou no mês da Bahia do atendimento.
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
  const [ativos, [noMes]] = await Promise.all([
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
  ]);
  const usadosNoMes = noMes?.total ?? 0;
  return {
    ativoEm: ativos.length >= ativosPermitidos ? (ativos[0]?.inicio.toISOString() ?? null) : null,
    usadosNoMes,
    limiteMensal: servico.limiteMensal,
    limiteAtingido: servico.limiteMensal !== null && usadosNoMes >= servico.limiteMensal,
  };
}
