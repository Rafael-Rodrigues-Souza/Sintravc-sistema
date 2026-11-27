import { and, gt, inArray, isNull, lte, or } from "drizzle-orm";

import { registrarAtividade } from "@/lib/atividade";
import type { Transacao } from "@/lib/db";
import { parceiro } from "@/lib/db/schema";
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

/** O parceiro como a Atividade o descreve. */
export type AlvoDoParceiro = { id: string; nome: string };

/** Grava a ação na Atividade, na transação de quem chamou. Sem `quem`, o ator é o sistema (T06). */
export async function registrar(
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
