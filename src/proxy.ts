import { NextResponse, type NextRequest } from "next/server";

import { lerEnvSite } from "@/lib/env";
import { destinoDe } from "@/lib/redirecionamentos";
import { ehAreaDoSiteNovo, estaEm, PAINEL } from "@/lib/redirecionamentos/origem";

/**
 * Na ordem:
 * 1. endereço do site antigo responde 301 direto ao novo (B2, D7, E75), também com a barra do fim;
 * 2. a barra do fim sai com 308, como o Next fazia (`skipTrailingSlashRedirect` no next.config, para o
 *    endereço antigo com barra dar um salto só);
 * 3. painel: passa o endereço pedido (x-sintravc-caminho), para a sessão vencida voltar à mesma página
 *    depois do login (E05, N3) e a tela 403 dizer qual área é. A permissão é conferida em cada página;
 * 4. fora da produção (INDEXAR_SITE), a página sai com X-Robots-Tag: noindex.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const { URL_SITE, INDEXAR_SITE } = lerEnvSite();

  // A navegação interna do site novo (RSC) nunca pede endereço antigo: só a página aberta consulta.
  const abrirPagina = (request.method === "GET" || request.method === "HEAD") && !request.headers.has("rsc");
  if (abrirPagina && !ehAreaDoSiteNovo(pathname + search)) {
    const destino = await destinoDe(pathname, search);
    if (destino) return NextResponse.redirect(new URL(destino, URL_SITE), 301);
  }

  if (pathname.length > 1 && pathname.endsWith("/")) {
    const semBarra = request.nextUrl.clone();
    semBarra.pathname = pathname.replace(/\/+$/, "");
    return NextResponse.redirect(semBarra, 308);
  }

  if (estaEm(pathname, PAINEL)) {
    const cabecalhos = new Headers(request.headers);
    cabecalhos.set("x-sintravc-caminho", pathname + search);
    return NextResponse.next({ request: { headers: cabecalhos } });
  }

  const resposta = NextResponse.next();
  if (!INDEXAR_SITE) resposta.headers.set("X-Robots-Tag", "noindex, nofollow");
  return resposta;
}

export const config = {
  // O Next só aceita aqui um texto fixo. Fora ficam os arquivos do Next e a API (envio de arquivos
  // grandes), que já estão em CAMINHOS_DO_SITE_NOVO; o resto da lista é conferido no código acima.
  matcher: ["/((?!_next/|api/).*)"],
};
