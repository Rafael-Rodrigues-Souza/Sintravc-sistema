import { and, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";

import { registrarAtividade } from "@/lib/atividade";
import type { Transacao } from "@/lib/db";
import { categoria, parceiro } from "@/lib/db/schema";
import type { QuemDaEquipe } from "@/lib/permissoes";

import { ESTADOS_PROGRAMADOS } from "./regras";

/**
 * No site agora, no banco: agendado ou publicado, com `comeca_em ≤ agora` (ou vazio) e
 * `agora < vence_em` (ou vazio) (E64). É o mesmo que `situacaoDo() === "no_site"`.
 */
export function filtroNoSite(agora: Date) {
  return and(
    inArray(parceiro.estado, [...ESTADOS_PROGRAMADOS]),
    or(isNull(parceiro.comecaEm), lte(parceiro.comecaEm, agora)),
    or(isNull(parceiro.venceEm), gt(parceiro.venceEm, agora)),
  );
}

/** A categoria tem o escopo Benefícios (P1): as únicas que o parceiro pode usar. */
export const filtroCategoriaDeBeneficios = () => sql`'beneficios' = any(${categoria.escopos})`;

export type LinhaParceiro = typeof parceiro.$inferSelect;

/** Trava a linha do parceiro na transação (as ações do painel e a T06). Null se não existe mais. */
export async function travarParceiro(tx: Transacao, id: string): Promise<LinhaParceiro | null> {
  const [atual] = await tx.select().from(parceiro).where(eq(parceiro.id, id)).for("update");
  return atual ?? null;
}

/**
 * Marca o parceiro que foi ao site (E07): daí em diante não se exclui. A data de publicação fica a
 * primeira; `quando` só vale se ainda não havia uma. Já marcado, não muda nada.
 */
export function marcarPublicado(atual: Pick<LinhaParceiro, "jaPublicado" | "publicadoEm"> | null | undefined, quando: Date) {
  if (atual?.jaPublicado) return {};
  return { jaPublicado: true, publicadoEm: atual?.publicadoEm ?? quando };
}

/** O parceiro como a Atividade o descreve. */
export type AlvoDoParceiro = { id: string; nome: string };

/** Grava a ação na Atividade, na transação de quem chamou. Sem `quem`, o ator é o sistema (T06). */
export async function registrarAtividadeDoParceiro(
  tx: Transacao,
  quem: QuemDaEquipe | null,
  alvo: AlvoDoParceiro,
  acao: string,
  detalhe: Record<string, unknown> = {},
) {
  await registrarAtividade(tx, {
    ator: quem ? { tipo: "pessoa", id: quem.id } : { tipo: "sistema" },
    acao: `parceiro.${acao}`,
    area: "beneficios",
    alvo: { tipo: "parceiro", id: alvo.id, rotulo: alvo.nome },
    detalhe,
  });
}
