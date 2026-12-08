import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import sitemap from "@/app/sitemap";
import { banco } from "@/lib/db";
import { conteudo, conteudoVersao } from "@/lib/db/schema";
import { pessoaDaEquipe } from "@/testes/equipe";
import { conteudoGravado, criadosDaVisaoGeral } from "@/testes/visao-geral";

const criados = criadosDaVisaoGeral();
afterEach(() => criados.apagar());

/** Um conteúdo com endereço, no estado pedido, e a versão 1 gravada `dias` atrás. */
async function gravar(tipo: (typeof conteudo.$inferInsert)["tipo"], estado: (typeof conteudo.$inferInsert)["estado"], dias = 0) {
  const autor = await pessoaDaEquipe("ADM");
  const slug = `mapa-${randomUUID().slice(0, 8)}`;
  const ar = estado === "rascunho" ? {} : { versao: 1, jaPublicado: true, publicadoEm: new Date() };
  const c = await conteudoGravado(criados, autor, { tipo, estado, slug, ...ar });
  const criadoEm = new Date(Date.now() - dias * 86_400_000);
  if (estado !== "rascunho") {
    await banco().insert(conteudoVersao).values({ conteudoId: c.id, versao: 1, criadoPor: autor.id, criadoEm, snapshot: { formato: 1, tipo, dados: {} } });
  }
  return { slug, criadoEm };
}

describe("sitemap.xml (RNF08, E75)", () => {
  it("as páginas fixas, as notícias e os documentos no ar, com a data da versão no ar", async () => {
    const noticia = await gravar("noticia", "publicado", 3);
    const edital = await gravar("edital", "publicado");
    const acordo = await gravar("acordo", "publicado");
    const fora = await Promise.all([
      gravar("noticia", "rascunho"),
      gravar("noticia", "agendado"),
      gravar("noticia", "oculto"),
      gravar("edital", "arquivado"),
    ]);

    const mapa = await sitemap();
    const urls = mapa.map((m) => m.url);
    const base = process.env.URL_SITE;

    expect(urls).toEqual(expect.arrayContaining([base, `${base}/noticias`, `${base}/documentos/editais`, `${base}/contato`, `${base}/termos-de-uso`]));
    expect(mapa).toContainEqual({ url: `${base}/noticias/${noticia.slug}`, lastModified: noticia.criadoEm });
    expect(urls).toContain(`${base}/documentos/editais/${edital.slug}`);
    expect(urls).toContain(`${base}/documentos/acordos-coletivos/${acordo.slug}`);
    for (const { slug } of fora) expect(urls.some((u) => u.endsWith(slug))).toBe(false);
    expect(urls.some((u) => u.includes("/painel"))).toBe(false);
  });
});
