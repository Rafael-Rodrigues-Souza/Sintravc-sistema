import { z } from "zod";

import { lerCorpoAte } from "@/lib/corpo-limitado";
import { registrarVisualizacao } from "@/lib/noticias-do-site/consultas";
import { reservarVisualizacao } from "@/lib/noticias-do-site/limite-de-visualizacoes";
import { exigir } from "@/lib/permissoes";

export const dynamic = "force-dynamic";

/** O aviso tem só o id da notícia (uns 45 bytes). Proteção técnica, fora do Parametro (E71, E89). */
const CORPO_MAXIMO_BYTES = 1024;

const esquema = z.object({ id: z.uuid() });

/**
 * T17 · contador das “Mais lidas” (E30, E59). O navegador avisa depois que a notícia aparece; o
 * servidor soma +1 no dia, só se ela está no ar. Pública, mas passa por `pode()` como toda rota
 * (spec §11 T2). Não lê nem grava cookie, não guarda IP nem pessoa (o limite por conexão fica só na memória, E95): a resposta é vazia (204).
 */
export async function POST(request: Request) {
  exigir({ tipo: "visitante" }, "ver", { tipo: "site_publico" });
  const corpo = await lerCorpoAte(request, CORPO_MAXIMO_BYTES).catch(() => Buffer.alloc(0)); // conexão caiu: 400
  if (!corpo) return new Response(null, { status: 413 });
  const validado = esquema.safeParse(lerJson(corpo.toString("utf8")));
  if (!validado.success) return new Response(null, { status: 400 });
  // Passou do limite da conexão: a resposta é a mesma, só não soma (E95).
  const reserva = reservarVisualizacao(request.headers, validado.data.id);
  if (reserva && !(await registrarVisualizacao(validado.data.id))) reserva.desfazer(); // não está no ar
  return new Response(null, { status: 204 });
}

function lerJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}
