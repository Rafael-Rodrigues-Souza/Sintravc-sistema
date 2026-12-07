import { NextResponse, type NextRequest } from "next/server";

import { lerEnvSite } from "@/lib/env";
import { destinoDe } from "@/lib/redirecionamentos";

/**
 * Painel: passa o endereço pedido (cabeçalho x-sintravc-caminho). Com ele, a sessão vencida volta
 * para a mesma página depois do login (E05, N3) e a tela 403 diz qual área é. A permissão não é
 * decidida aqui: cada página confere no servidor (sessaoDaEquipe, exigirArea).
 *
 * Site: endereço do site antigo responde 301 para o novo (B2, D7, E75); fora da produção
 * (INDEXAR_SITE), toda página sai com X-Robots-Tag: noindex.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname === "/painel" || pathname.startsWith("/painel/")) {
    const cabecalhos = new Headers(request.headers);
    cabecalhos.set("x-sintravc-caminho", pathname + search);
    return NextResponse.next({ request: { headers: cabecalhos } });
  }

  const { URL_SITE, INDEXAR_SITE } = lerEnvSite();
  // A navegação interna do site novo (RSC) nunca pede endereço antigo: só a página aberta consulta.
  const abrirPagina = (request.method === "GET" || request.method === "HEAD") && !request.headers.has("rsc");
  const destino = abrirPagina ? await destinoDe(pathname, search) : null;
  if (destino) return NextResponse.redirect(new URL(destino, URL_SITE), 301);

  const resposta = NextResponse.next();
  if (!INDEXAR_SITE) resposta.headers.set("X-Robots-Tag", "noindex, nofollow");
  return resposta;
}

export const config = {
  // Tudo, menos os arquivos do Next, a API e os do `public` e de `src/app` (ícones). Não exclui por
  // extensão: endereços antigos ".html" e ".php" precisam chegar aqui.
  matcher: ["/((?!_next/|api/|site/|marca/|icon\\.png|apple-icon\\.png).*)"],
};
