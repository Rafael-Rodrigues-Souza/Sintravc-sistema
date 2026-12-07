import type { Metadata } from "next";

import { IMAGEM_PADRAO_COMPARTILHAR } from "@/lib/noticias-do-site/compartilhar";

/** O nome por extenso, no título da Home e na prévia do link dela. */
export const NOME_DO_SITE = "SINTRAVC · Sindicato dos Rodoviários de Vitória da Conquista";

const IMAGEM = {
  url: IMAGEM_PADRAO_COMPARTILHAR.caminho,
  width: IMAGEM_PADRAO_COMPARTILHAR.largura,
  height: IMAGEM_PADRAO_COMPARTILHAR.altura,
};

/**
 * Título, descrição, endereço canônico e prévia do link (Open Graph e X) de uma página fixa do site
 * (RNF08, E75). O `openGraph` da página substitui o do layout inteiro: por isso o nome do site e o
 * idioma vêm de novo aqui. Notícia e documento aberto montam os seus (capa e linha fina, P4).
 * Sem `titulo`, é a Home.
 */
export function metadadosDaPagina({ titulo, descricao, caminho }: { titulo?: string; descricao: string; caminho: string }): Metadata {
  const tituloCompleto = titulo ? `${titulo} · SINTRAVC` : NOME_DO_SITE;
  return {
    title: titulo ?? { absolute: NOME_DO_SITE },
    description: descricao,
    alternates: { canonical: caminho },
    openGraph: {
      title: tituloCompleto,
      description: descricao,
      url: caminho,
      siteName: "SINTRAVC",
      locale: "pt_BR",
      type: "website",
      images: [IMAGEM],
    },
    twitter: { card: "summary_large_image", title: tituloCompleto, description: descricao, images: [IMAGEM.url] },
  };
}
