import { inArray } from "drizzle-orm";

import { banco } from "@/lib/db";
import { redirecionamentoUrl } from "@/lib/db/schema";

import { normalizarCaminho } from "./origem";

/**
 * O destino de um endereço do site antigo, ou null (E75). Procura primeiro com a consulta
 * ("/?p=12"), depois só o caminho. Busca pela chave primária a cada página aberta, sem cache:
 * depois de importar, vale na hora. Se o banco falhar, segue sem redirecionar (o site não cai por isso).
 */
export async function destinoDe(caminho: string, consulta: string): Promise<string | null> {
  const comConsulta = normalizarCaminho(caminho + consulta);
  const soCaminho = normalizarCaminho(caminho);
  const candidatos = [...new Set([comConsulta, soCaminho].filter((c): c is string => c !== null))];
  if (candidatos.length === 0) return null;
  try {
    const linhas = await banco()
      .select({ origem: redirecionamentoUrl.origem, destino: redirecionamentoUrl.destino })
      .from(redirecionamentoUrl)
      .where(inArray(redirecionamentoUrl.origem, candidatos));
    return (linhas.find((l) => l.origem === comConsulta) ?? linhas[0])?.destino ?? null;
  } catch (erro) {
    console.error("Redirecionamentos: falha ao consultar o banco; seguindo sem redirecionar.", erro);
    return null;
  }
}
