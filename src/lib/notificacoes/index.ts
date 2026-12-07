/**
 * Notificações do painel (RN59, E74): cada pessoa lê e marca só as próprias. Marcar como lida não vai
 * para a Atividade: não muda nada do sindicato.
 */
import { and, count, desc, eq, isNull } from "drizzle-orm";

import { banco } from "@/lib/db";
import { notificacaoEquipe } from "@/lib/db/schema";
import { exigir, type QuemDaEquipe } from "@/lib/permissoes";

import type { TipoDeNotificacao } from "./textos";

const RECURSO = { tipo: "notificacao_painel" } as const;

/** Limite técnico (E74): as mais novas que a lista mostra; as antigas saem na limpeza de 90 dias (#25). */
export const LIMITE_DA_LISTA = 50;

export type Notificacao = { id: string; tipo: TipoDeNotificacao; texto: string; link: string | null; lida: boolean; criadaEm: Date };

const daPessoa = (quem: QuemDaEquipe) => eq(notificacaoEquipe.pessoaId, quem.id);

export async function listarNotificacoes(quem: QuemDaEquipe): Promise<Notificacao[]> {
  exigir(quem, "ver", RECURSO);
  const linhas = await banco()
    .select({
      id: notificacaoEquipe.id,
      tipo: notificacaoEquipe.tipo,
      texto: notificacaoEquipe.texto,
      link: notificacaoEquipe.link,
      lidaEm: notificacaoEquipe.lidaEm,
      criadaEm: notificacaoEquipe.criadoEm,
    })
    .from(notificacaoEquipe)
    .where(daPessoa(quem))
    .orderBy(desc(notificacaoEquipe.id))
    .limit(LIMITE_DA_LISTA);
  return linhas.map(({ lidaEm, ...n }) => ({ ...n, lida: lidaEm !== null }));
}

export async function contarNaoLidas(quem: QuemDaEquipe): Promise<number> {
  exigir(quem, "ver", RECURSO);
  const [linha] = await banco()
    .select({ total: count() })
    .from(notificacaoEquipe)
    .where(and(daPessoa(quem), isNull(notificacaoEquipe.lidaEm)));
  return linha?.total ?? 0;
}

/** Marca uma notificação da própria pessoa; a de outra pessoa não muda (nem dá erro). */
export async function marcarLida(quem: QuemDaEquipe, id: string): Promise<void> {
  exigir(quem, "ver", RECURSO);
  await banco()
    .update(notificacaoEquipe)
    .set({ lidaEm: new Date() })
    .where(and(eq(notificacaoEquipe.id, id), daPessoa(quem), isNull(notificacaoEquipe.lidaEm)));
}

export async function marcarTodasLidas(quem: QuemDaEquipe): Promise<void> {
  exigir(quem, "ver", RECURSO);
  await banco()
    .update(notificacaoEquipe)
    .set({ lidaEm: new Date() })
    .where(and(daPessoa(quem), isNull(notificacaoEquipe.lidaEm)));
}
