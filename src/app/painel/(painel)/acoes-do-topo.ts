"use server";

import { sessaoDaEquipe } from "@/lib/acesso/sessao-da-equipe";
import { buscarNoPainel, type GrupoDaBusca } from "@/lib/busca";
import { contarNaoLidas, listarNotificacoes, marcarLida, marcarTodasLidas, type Notificacao } from "@/lib/notificacoes";
import { ehUuid } from "@/lib/uuid";

/**
 * Ações do topo do painel (E74): o sino e a busca global. Toda a equipe pode; cada pessoa lê e marca
 * só as próprias notificações (a lib filtra pela pessoa da sessão, RNF01).
 */

export async function acaoContarNaoLidas(): Promise<number> {
  return contarNaoLidas((await sessaoDaEquipe()).quem);
}

export async function acaoListarNotificacoes(): Promise<Notificacao[]> {
  return listarNotificacoes((await sessaoDaEquipe()).quem);
}

export async function acaoMarcarLida(id: unknown): Promise<void> {
  if (!ehUuid(id)) return;
  await marcarLida((await sessaoDaEquipe()).quem, id);
}

export async function acaoMarcarTodasLidas(): Promise<void> {
  await marcarTodasLidas((await sessaoDaEquipe()).quem);
}

export async function acaoBuscar(termo: unknown): Promise<GrupoDaBusca[]> {
  if (typeof termo !== "string") return [];
  return buscarNoPainel(termo, { quem: (await sessaoDaEquipe()).quem });
}
