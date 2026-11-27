import { and, asc, eq, gt, inArray, isNull, lte, or } from "drizzle-orm";

import { banco, type Transacao } from "@/lib/db";
import { parceiro } from "@/lib/db/schema";
import type { PedidoParceiro } from "@/lib/tarefas/fila";

import { registrar } from "./comum";
import { ESTADOS_PROGRAMADOS, estaProgramado, jaVenceu } from "./regras";

export type ResultadoVirada = { tipo: "feita" } | { tipo: "ignorada" };
type LinhaParceiro = typeof parceiro.$inferSelect;

const atrasoDesde = (marcadoPara: Date, agora: Date) => ({
  marcado_para: marcadoPara.toISOString(),
  atraso_segundos: Math.max(0, Math.round((agora.getTime() - marcadoPara.getTime()) / 1000)),
});

/**
 * O agendado cujo “Começa em” chegou (e que ainda não venceu) entra no site. Com `marcadoPara`
 * (pedido no horário), o começo tem de ser exatamente essa hora: senão o pedido é velho.
 */
function podeEntrar(atual: LinhaParceiro, agora: Date, marcadoPara?: Date): atual is LinhaParceiro & { comecaEm: Date } {
  if (atual.estado !== "agendado" || !atual.comecaEm || atual.comecaEm.getTime() > agora.getTime()) return false;
  if (marcadoPara && atual.comecaEm.getTime() !== marcadoPara.getTime()) return false;
  // Já vencido (o servidor ficou fora do ar o período todo): a virada que vale é a de vencer.
  return !jaVenceu(atual.venceEm, agora);
}

/** O agendado ou publicado cujo “Válido até” passou vai para Arquivado. Com `marcadoPara`, como acima. */
function podeVencer(atual: LinhaParceiro, agora: Date, marcadoPara?: Date): atual is LinhaParceiro & { venceEm: Date } {
  if (!estaProgramado(atual.estado) || !atual.venceEm || !jaVenceu(atual.venceEm, agora)) return false;
  return !marcadoPara || atual.venceEm.getTime() === marcadoPara.getTime();
}

async function entrar(tx: Transacao, atual: LinhaParceiro & { comecaEm: Date }, agora: Date, detalhe: Record<string, unknown> = {}) {
  await tx
    .update(parceiro)
    .set({ estado: "publicado", jaPublicado: true, publicadoEm: atual.publicadoEm ?? atual.comecaEm })
    .where(eq(parceiro.id, atual.id));
  await registrar(tx, null, atual, "entrar_no_site", { ...atrasoDesde(atual.comecaEm, agora), ...detalhe });
}

async function vencer(tx: Transacao, atual: LinhaParceiro & { venceEm: Date }, agora: Date, detalhe: Record<string, unknown> = {}) {
  await tx
    .update(parceiro)
    .set({ estado: "arquivado", arquivadoEm: atual.venceEm, jaPublicado: true, publicadoEm: atual.publicadoEm ?? atual.comecaEm ?? atual.venceEm })
    .where(eq(parceiro.id, atual.id));
  await registrar(tx, null, atual, "vencer", { ...atrasoDesde(atual.venceEm, agora), ...detalhe });
}

/** Trava a linha e faz a virada, se ela ainda vale. Devolve se fez. */
async function virar(id: string, virada: PedidoParceiro["virada"], agora: Date, marcadoPara?: Date, detalhe?: Record<string, unknown>) {
  return banco().transaction(async (tx) => {
    const [atual] = await tx.select().from(parceiro).where(eq(parceiro.id, id)).for("update");
    if (!atual) return false;
    if (virada === "entrar") {
      if (!podeEntrar(atual, agora, marcadoPara)) return false;
      await entrar(tx, atual, agora, detalhe);
      return true;
    }
    if (!podeVencer(atual, agora, marcadoPara)) return false;
    await vencer(tx, atual, agora, detalhe);
    return true;
  });
}

/**
 * T06 · Parceiros (spec §6; RN57, E64), no horário. O site já segue o relógio; esta tarefa acerta o
 * `estado` e grava a Atividade, com o ator "sistema" e o atraso.
 *
 * Idempotente: se o parceiro não está mais marcado para esta hora (datas mudaram, arquivado, voltou
 * a rascunho, excluído) ou a virada já foi feita, não faz nada.
 */
export async function executarViradaDoParceiro(pedido: PedidoParceiro, deps: { agora?: Date } = {}): Promise<ResultadoVirada> {
  const feita = await virar(pedido.parceiroId, pedido.virada, deps.agora ?? new Date(), new Date(pedido.para));
  return { tipo: feita ? "feita" : "ignorada" };
}

export type ResultadoVarredura = { entraram: number; venceram: number };

/**
 * T06 · varredura diária às 00h05 da Bahia (E64): a rede de segurança dos pedidos no horário. Acerta
 * o estado de todo parceiro que já devia ter entrado no site ou vencido, um por vez, cada um na sua
 * transação, com as mesmas conferências do pedido no horário. Rodar de novo não faz nada.
 */
export async function varrerParceiros(deps: { agora?: Date } = {}): Promise<ResultadoVarredura> {
  const agora = deps.agora ?? new Date();
  const vencidos = await banco()
    .select({ id: parceiro.id })
    .from(parceiro)
    .where(and(inArray(parceiro.estado, [...ESTADOS_PROGRAMADOS]), lte(parceiro.venceEm, agora)))
    .orderBy(asc(parceiro.id));
  const paraEntrar = await banco()
    .select({ id: parceiro.id })
    .from(parceiro)
    .where(and(eq(parceiro.estado, "agendado"), lte(parceiro.comecaEm, agora), or(isNull(parceiro.venceEm), gt(parceiro.venceEm, agora))))
    .orderBy(asc(parceiro.id));

  const resultado: ResultadoVarredura = { entraram: 0, venceram: 0 };
  for (const { id } of vencidos) if (await virar(id, "vencer", agora, undefined, { pela: "varredura" })) resultado.venceram++;
  for (const { id } of paraEntrar) if (await virar(id, "entrar", agora, undefined, { pela: "varredura" })) resultado.entraram++;
  return resultado;
}
