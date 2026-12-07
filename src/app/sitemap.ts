import type { MetadataRoute } from "next";

import { lerEnvSite } from "@/lib/env";
import { conteudosNoAr, PAGINAS_FIXAS } from "@/lib/site/enderecos-no-ar";

// Lido a cada pedido: o que vai ao ar entra na hora, e o URL_SITE é o do ambiente, não o do build.
export const dynamic = "force-dynamic";

/** Mapa do site (RNF08, E75): as páginas fixas, as notícias e os documentos no ar. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { URL_SITE } = lerEnvSite();
  const conteudos = await conteudosNoAr();
  return [
    ...PAGINAS_FIXAS.map((caminho) => ({ url: `${URL_SITE}${caminho === "/" ? "" : caminho}` })),
    ...conteudos.map((c) => ({ url: `${URL_SITE}${c.caminho}`, lastModified: c.atualizadoEm })),
  ];
}
