import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Transacao } from "@/lib/db";
import { agendamento, pessoaAtendida, servico, servicoResponsavel } from "@/lib/db/schema";
import { exigir, type AcaoDe, type QuemDaEquipe } from "@/lib/permissoes";

import { ErroAgenda } from "./agendar";
import { MENSAGEM_MAXIMO } from "./atendimento-limites";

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

/** O mínimo de um atendimento para o rótulo e o detalhe da Atividade. */
export type AtendimentoDaAtividade = { pessoa: { id: string; nome: string }; servico: { id: string; nome: string }; linha: { inicio: Date } };

/** O rótulo do alvo na Atividade: “Gilson · Salão”. */
export const rotuloDoAtendimento = (atendimento: Pick<AtendimentoDaAtividade, "pessoa" | "servico">) => `${atendimento.pessoa.nome} · ${atendimento.servico.nome}`;

/** O que todo registro do atendimento leva no detalhe da Atividade. */
export const detalheDoAtendimento = (atendimento: AtendimentoDaAtividade) => ({
  pessoa_atendida_id: atendimento.pessoa.id,
  pessoa_atendida: atendimento.pessoa.nome,
  servico_id: atendimento.servico.id,
  servico: atendimento.servico.nome,
  inicio: atendimento.linha.inicio.toISOString(),
});

/** Os responsáveis de cada serviço (ResponsavelServico, RN19), a partir das linhas lidas de uma vez. */
export function responsaveisPorServico(linhas: readonly { servicoId: string; pessoaId: string }[]): (servicoId: string) => string[] {
  const porServico = new Map<string, string[]>();
  for (const l of linhas) porServico.set(l.servicoId, [...(porServico.get(l.servicoId) ?? []), l.pessoaId]);
  return (servicoId) => porServico.get(servicoId) ?? [];
}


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
