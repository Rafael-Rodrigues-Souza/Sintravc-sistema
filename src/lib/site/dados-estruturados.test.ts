import { describe, expect, it } from "vitest";

import { dadosDaNoticia, dadosDaOrganizacao, jsonLd } from "./dados-estruturados";

const URL_SITE = "https://sintravc.org.br";

const config = {
  contato: {
    endereco: "Rua Laudicéia Gusmão, 586 - Centro",
    cidade: "Vitória da Conquista - BA",
    cep: "[CEP a definir pelo sindicato]",
    telefone: "7734234959",
    email: "contato@sintravc.org.br",
  },
  redes: { instagram: "https://instagram.com/sintravc", youtube: null, facebook: "https://facebook.com/sintravc", canalWhatsapp: null },
} as unknown as Parameters<typeof dadosDaOrganizacao>[0];

describe("dados estruturados (JSON-LD, #112)", () => {
  it("Organization só com o que a ConfigSite confirma: marcador e rede vazia ficam de fora", () => {
    const org = dadosDaOrganizacao(config, URL_SITE);
    expect(org).toMatchObject({ "@type": "Organization", url: URL_SITE, logo: `${URL_SITE}/marca/sintravc-preta.png`, telephone: "+557734234959" });
    expect(org.address).toMatchObject({ streetAddress: "Rua Laudicéia Gusmão, 586 - Centro", addressLocality: "Vitória da Conquista - BA" });
    expect(org.address.postalCode).toBeUndefined();
    expect(org.sameAs).toEqual(["https://instagram.com/sintravc", "https://facebook.com/sintravc"]);
  });

  it("NewsArticle: sem capa usa a imagem padrão; sem versão nova, a data de mudança é a de publicação", () => {
    const publicadoEm = new Date("2026-12-01T11:00:00Z");
    const noticia = { slug: "mutirao", dados: { titulo: "Mutirão" }, publicadoEm, atualizadoEm: null, categoria: null, capa: null } as unknown as Parameters<
      typeof dadosDaNoticia
    >[0];
    const artigo = dadosDaNoticia(noticia, URL_SITE, "/site/compartilhar.png");
    expect(artigo).toMatchObject({
      "@type": "NewsArticle",
      headline: "Mutirão",
      url: `${URL_SITE}/noticias/mutirao`,
      image: [`${URL_SITE}/site/compartilhar.png`],
      datePublished: publicadoEm.toISOString(),
      dateModified: publicadoEm.toISOString(),
    });
    expect(artigo).not.toHaveProperty("articleSection");
  });

  it("o texto do script não fecha a tag com um título que tem </script>", () => {
    const texto = jsonLd({ headline: "</script><b>" });
    expect(texto).not.toContain("<");
    expect(JSON.parse(texto)).toEqual({ headline: "</script><b>" });
  });
});
