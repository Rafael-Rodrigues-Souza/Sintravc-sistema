import type { MetadataRoute } from "next";

import { lerEnvSite } from "@/lib/env";

// Lido a cada pedido: a mesma imagem serve à homologação (fora do Google) e à produção (E75).
export const dynamic = "force-dynamic";

/** Só a produção (INDEXAR_SITE=true) é indexada; o painel e a API nunca. */
export default function robots(): MetadataRoute.Robots {
  const { URL_SITE, INDEXAR_SITE } = lerEnvSite();
  if (!INDEXAR_SITE) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/painel", "/api"] },
    sitemap: `${URL_SITE}/sitemap.xml`,
  };
}
