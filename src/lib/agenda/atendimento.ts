import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Transacao } from "@/lib/db";
import { agendamento, pessoaAtendida, servico, servicoResponsavel } from "@/lib/db/schema";
import { exigir, type AcaoDe, type QuemDaEquipe } from "@/lib/permissoes";

import { ErroAgenda } from "./agendar";

/**
 * O agendamento de uma ação da equipe (presença, cancelar, remarcar, E68), lido e travado (FOR UPDATE) na
 * transação da ação, com o serviço, os responsáveis e a pessoa. A permissão é conferida aqui, com os
 * responsáveis lidos já na transação (RN56).
 */
export async function atendimentoParaAcao(tx: Transacao, id: string, quem: QuemDaEquipe, acao: AcaoDe<"agenda">) {
  if (!z.uuid().safeParse(id).success) throw new ErroAgenda("agendamento", "Este atendimento não existe mais. Atualize a página.");
  const [linha] = await tx.select().from(agendamento).where(eq(agendamento.id, id)).for("update");
  if (!linha) throw new ErroAgenda("agendamento", "Este atendimento não existe mais. Atualize a página.");
  const [[doServico], responsaveis, [pessoa]] = await Promise.all([
    tx.select().from(servico).where(eq(servico.id, linha.servicoId)),
    tx.select({ id: servicoResponsavel.pessoaId }).from(servicoResponsavel).where(eq(servicoResponsavel.servicoId, linha.servicoId)),
    tx
      .select({ id: pessoaAtendida.id, nome: pessoaAtendida.nome, titularId: pessoaAtendida.titularId })
      .from(pessoaAtendida)
      .where(eq(pessoaAtendida.id, linha.pessoaAtendidaId)),
  ]);
  const recurso = { tipo: "agenda", servico: { responsaveisIds: responsaveis.map((r) => r.id) } } as const;
  exigir(quem, acao, recurso);
  return { linha, servico: doServico!, pessoa: pessoa!, recurso };
}

export type AtendimentoParaAcao = Awaited<ReturnType<typeof atendimentoParaAcao>>;

/** O rótulo do alvo na Atividade: “Gilson · Salão”. */
export const rotuloDoAtendimento = (a: Pick<AtendimentoParaAcao, "pessoa" | "servico">) => `${a.pessoa.nome} · ${a.servico.nome}`;

/** O que todo registro do atendimento leva no detalhe da Atividade. */
export const detalheDoAtendimento = (a: AtendimentoParaAcao) => ({
  pessoa_atendida_id: a.pessoa.id,
  pessoa_atendida: a.pessoa.nome,
  servico_id: a.servico.id,
  servico: a.servico.nome,
  inicio: a.linha.inicio.toISOString(),
});
