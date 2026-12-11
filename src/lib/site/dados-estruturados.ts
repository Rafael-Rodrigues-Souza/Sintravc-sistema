import { RODAPE } from "@/conteudo/site";
import { ehMarcador, type ConfigSite } from "@/lib/config-site";
import type { NoticiaPublica } from "@/lib/noticias-do-site/consultas";

/**
 * Dados estruturados (JSON-LD, schema.org) do site (#112): `Organization` no layout e `NewsArticle`
 * na notícia aberta. Só com o que já está na ConfigSite e no conteúdo do site: campo vazio ou com
 * marcador “[…]” fica de fora, para não publicar dado que o sindicato não confirmou.
 */

const LOGO = "/marca/sintravc-preta.png";

function organizacaoResumida(urlSite: string) {
  return { "@type": "Organization", name: RODAPE.nomeCompleto, url: urlSite, logo: `${urlSite}${LOGO}` };
}

export function dadosDaOrganizacao(config: ConfigSite, urlSite: string) {
  const { contato, redes } = config;
  const confirmado = (valor: string) => (valor.trim() && !ehMarcador(valor) ? valor.trim() : undefined);
  return {
    "@context": "https://schema.org",
    ...organizacaoResumida(urlSite),
    alternateName: "SINTRAVC",
    telephone: `+55${contato.telefone}`,
    email: contato.email,
    address: {
      "@type": "PostalAddress",
      streetAddress: confirmado(contato.endereco),
      addressLocality: confirmado(contato.cidade),
      postalCode: confirmado(contato.cep),
      addressCountry: "BR",
    },
    sameAs: [redes.instagram, redes.youtube, redes.facebook].filter((r): r is string => Boolean(r)),
  };
}

export function dadosDaNoticia(noticia: NoticiaPublica, urlSite: string, imagemPadrao: string) {
  const url = `${urlSite}/noticias/${noticia.slug}`;
  const imagem = noticia.capa?.original ?? `${urlSite}${imagemPadrao}`;
  return {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: noticia.dados.titulo,
    mainEntityOfPage: url,
    url,
    image: [imagem],
    datePublished: noticia.publicadoEm.toISOString(),
    dateModified: (noticia.atualizadoEm ?? noticia.publicadoEm).toISOString(),
    ...(noticia.categoria ? { articleSection: noticia.categoria.nome } : {}),
    author: organizacaoResumida(urlSite),
    publisher: organizacaoResumida(urlSite),
  };
}

/** O texto do `<script type="application/ld+json">`, sem `<` cru: um título com “</script>” não fecha a tag. */
export function jsonLd(dados: object): string {
  return JSON.stringify(dados).replace(/</g, "\\u003c");
}
