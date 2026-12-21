import { NextResponse, type NextRequest } from "next/server";

import { comVoltar } from "@/lib/acesso/sessao";
import { googleLigado, voltarDoGoogle, type ResultadoDoGoogle } from "@/lib/acesso/google";
import { lerEnvSite } from "@/lib/env";

export const dynamic = "force-dynamic";

/** A volta do Google (E91). Os cookies saem pelo plugin nextCookies do Better Auth. */
export async function GET(pedido: NextRequest) {
  let resultado: ResultadoDoGoogle = { tipo: "recusado" };
  try {
    if (googleLigado()) {
      resultado = await voltarDoGoogle(Object.fromEntries(pedido.nextUrl.searchParams), { cabecalhos: pedido.headers });
    }
  } catch (erro) {
    console.error("Não consegui concluir a entrada com o Google:", erro);
  }
  return NextResponse.redirect(new URL(destino(resultado), lerEnvSite().URL_SITE), 303);
}

function destino(resultado: ResultadoDoGoogle): string {
  switch (resultado.tipo) {
    case "entrou":
      return resultado.voltar;
    case "precisa_codigo":
      return comVoltar("/painel/entrar/codigo", resultado.voltar);
    // Sempre o mesmo endereço, para não dizer quem tem acesso.
    case "recusado":
      return "/painel/entrar?motivo=google";
  }
}
