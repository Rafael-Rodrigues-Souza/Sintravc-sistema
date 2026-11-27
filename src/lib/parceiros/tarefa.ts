import { and, asc, eq, gt, inArray, isNull, lte, or } from "drizzle-orm";

import { banco, type Transacao } from "@/lib/db";
import { parceiro } from "@/lib/db/schema";
import type { PedidoParceiro } from "@/lib/tarefas/fila";

import { registrar } from "./comum";

export type ResultadoVirada = { tipo: "feita" } | { tipo: "ignorada" };
type LinhaParceiro = typeof parceiro.$inferSelect;

const atrasoDesde = (marcadoPara: Date, agora: Date) => ({
  marcado_para: marcadoPara.toISOString(),
  atraso_segundos: Math.max(0, Math.round((agora.getTime() - marcadoPara.getTime()) / 1000)),
});

async function entrar(tx: Transacao, atual: LinhaParceiro, detalhe: Record<string, unknown>) {
  await tx
    .update(parceiro)
    .set({ estado: "publicado", jaPublicado: true, publicadoEm: atual.publicadoEm ?? atual.comecaEm })
    .where(eq(parceiro.id, atual.id));
  await registrar(tx, null, atual, "entrar_no_site", detalhe);
}

async function vencer(tx: Transacao, atual: LinhaParceiro, detalhe: Record<string, unknown>) {
  await tx
    .update(parceiro)
    .set({ estado: "arquivado", arquivadoEm: atual.venceEm, jaPublicado: true, publicadoEm: atual.publicadoEm ?? atual.comecaEm ?? atual.venceEm })
    .where(eq(parceiro.id, atual.id));
  await registrar(tx, null, atual, "vencer", detalhe);
}

/**
 * T06 · Parceiros (spec §6; RN57, E64), no horário. O site já segue o relógio; esta tarefa acerta o
 * `estado` e grava a Atividade, com o ator "sistema" e o atraso.
 *
 * Idempotente: se o parceiro não está mais marcado para esta hora (datas mudaram, arquivado, voltou
 * a rascunho, excluído) ou a virada já foi feita, não faz nada.
 */
export async function executarViradaDoParceiro(pedido: PedidoParceiro, deps: { agora?: Date } = {}): Promise<ResultadoVirada> {
  const marcadoPara = new Date(pedido.para);
  const agora = deps.agora ?? new Date();

  return banco().transaction(async (tx) => {
    const [atual] = await tx.select().from(parceiro).where(eq(parceiro.id, pedido.parceiroId)).for("update");
    if (!atual) return { tipo: "ignorada" };
    const detalhe = atrasoDesde(marcadoPara, agora);

    if (pedido.virada === "entrar") {
      if (atual.estado !== "agendado" || atual.comecaEm?.getTime() !== marcadoPara.getTime()) return { tipo: "ignorada" };
      // Já vencido (o servidor ficou fora do ar o período todo): a virada que vale é a de vencer.
      if (atual.venceEm && atual.venceEm.getTime() <= agora.getTime()) return { tipo: "ignorada" };
      await entrar(tx, atual, detalhe);
      return { tipo: "feita" };
    }

    const programado = atual.estado === "agendado" || atual.estado === "publicado";
    if (!programado || atual.venceEm?.getTime() !== marcadoPara.getTime()) return { tipo: "ignorada" };
    await vencer(tx, atual, detalhe);
    return { tipo: "feita" };
  });
}

export type ResultadoVarredura = { entraram: number; venceram: number };

/**
 * T06 · varredura diária às 00h05 da Bahia (E64): a rede de segurança dos pedidos no horário. Acerta
 * o estado de todo parceiro que já devia ter entrado no site ou vencido, um por vez, cada um na sua
 * transação. Rodar de novo não faz nada.
 */
export async function varrerParceiros(deps: { agora?: Date } = {}): Promise<ResultadoVarredura> {
  const agora = deps.agora ?? new Date();
  const programados = inArray(parceiro.estado, ["agendado", "publicado"]);

  const vencidos = await banco()
    .select({ id: parceiro.id })
    .from(parceiro)
    .where(and(programados, lte(parceiro.venceEm, agora)))
    .orderBy(asc(parceiro.id));
  const paraEntrar = await banco()
    .select({ id: parceiro.id })
    .from(parceiro)
    .where(and(eq(parceiro.estado, "agendado"), lte(parceiro.comecaEm, agora), or(isNull(parceiro.venceEm), gt(parceiro.venceEm, agora))))
    .orderBy(asc(parceiro.id));

  let venceram = 0;
  let entraram = 0;
  for (const { id } of vencidos) {
    const feita = await banco().transaction(async (tx) => {
      const [atual] = await tx.select().from(parceiro).where(eq(parceiro.id, id)).for("update");
      if (!atual || (atual.estado !== "agendado" && atual.estado !== "publicado") || !atual.venceEm || atual.venceEm > agora) return false;
      await vencer(tx, atual, { ...atrasoDesde(atual.venceEm, agora), pela: "varredura" });
      return true;
    });
    if (feita) venceram++;
  }
  for (const { id } of paraEntrar) {
    const feita = await banco().transaction(async (tx) => {
      const [atual] = await tx.select().from(parceiro).where(eq(parceiro.id, id)).for("update");
      if (!atual || atual.estado !== "agendado" || !atual.comecaEm || atual.comecaEm > agora) return false;
      if (atual.venceEm && atual.venceEm <= agora) return false;
      await entrar(tx, atual, { ...atrasoDesde(atual.comecaEm, agora), pela: "varredura" });
      return true;
    });
    if (feita) entraram++;
  }
  return { entraram, venceram };
}
