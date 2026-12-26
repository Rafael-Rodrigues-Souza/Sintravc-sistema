/**
 * Texto pesquisável do documento oficial, lido do PDF no envio (P3, T08, E46). Nunca impede o
 * envio: PDF escaneado, corrompido, grande demais ou lento volta sem texto, e a tela pede para a
 * pessoa digitar as palavras principais. Os limites vêm do Parametro (T4).
 */
import { ErroAoLerPdf, lerTextoDoPdf } from "@/lib/arquivos/ler-pdf";

import { LIMITE_TEXTO_PESQUISAVEL } from "./dados";

export type TextoExtraido =
  | { texto: string; temTexto: true }
  | { texto: ""; temTexto: false; motivo: "sem_texto" | "tempo" | "erro" };

/** Junta espaços e linhas em branco que o pdf.js deixa sobrando. */
function arrumar(texto: string): string {
  return texto
    .split("\n")
    .map((linha) => linha.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, LIMITE_TEXTO_PESQUISAVEL);
}

/** A leitura roda numa thread separada, com limite de memória (E95): um PDF adulterado não para o site. */
export async function extrairTextoDoPdf(
  bytes: Uint8Array,
  opcoes: { tempoMaximoMs: number; paginasMaximas: number },
): Promise<TextoExtraido> {
  try {
    const texto = arrumar(await lerTextoDoPdf(bytes, opcoes));
    return texto === "" ? { texto: "", temTexto: false, motivo: "sem_texto" } : { texto, temTexto: true };
  } catch (erro) {
    return { texto: "", temTexto: false, motivo: erro instanceof ErroAoLerPdf && erro.motivo === "tempo" ? "tempo" : "erro" };
  }
}
