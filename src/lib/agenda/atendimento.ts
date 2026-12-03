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

/** Até quantas letras a mensagem pronta para a pessoa pode ter (conferido também no banco). */
export const MENSAGEM_MAXIMO = 1000;

/** A mensagem para a pessoa sem espaços sobrando nas pontas; vazia vira null (E68). */
export function mensagemLimpa(mensagem: string | undefined): string | null {
  const limpa = (mensagem ?? "").trim();
  if (limpa.length > MENSAGEM_MAXIMO) throw new ErroAgenda("dados", `A mensagem pode ter até ${MENSAGEM_MAXIMO} letras.`);
  return limpa === "" ? null : limpa;
}

export type ContatoDaPessoa = { celular: string; doTitular: boolean };

/** O celular para avisar a pessoa (E68): o dela ou, no dependente sem celular, o do titular. */
export async function contatoDaPessoa(db: Pick<Transacao, "select">, pessoaId: string): Promise<ContatoDaPessoa | null> {
  const [pessoa] = await db.select({ celular: pessoaAtendida.celular, titularId: pessoaAtendida.titularId }).from(pessoaAtendida).where(eq(pessoaAtendida.id, pessoaId));
  if (!pessoa) return null;
  if (pessoa.celular) return { celular: pessoa.celular, doTitular: false };
  if (!pessoa.titularId) return null;
  const [titular] = await db.select({ celular: pessoaAtendida.celular }).from(pessoaAtendida).where(eq(pessoaAtendida.id, pessoa.titularId));
  return titular?.celular ? { celular: titular.celular, doTitular: true } : null;
}
