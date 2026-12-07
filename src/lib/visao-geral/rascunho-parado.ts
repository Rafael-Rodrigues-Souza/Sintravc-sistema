/**
 * Rascunho parado (P5, E74): rascunho sem mudança há mais de `alerta.rascunho_parado_dias` dias. Uma
 * regra só para o contador da Visão geral, a tarefa e o aviso das 07h.
 */
import { and, eq, lt, type SQL } from "drizzle-orm";

import { voltarDias } from "@/lib/datas";
import { conteudo } from "@/lib/db/schema";
import { lerParametro } from "@/lib/parametros";

export async function regraDoRascunhoParado(agora: Date): Promise<{ dias: number; parado: SQL }> {
  const dias = await lerParametro("alerta.rascunho_parado_dias");
  return { dias, parado: and(eq(conteudo.estado, "rascunho"), lt(conteudo.atualizadoEm, voltarDias(agora, dias)))! };
}
