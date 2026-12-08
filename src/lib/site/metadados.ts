import type { Metadata } from "next";

import { ERRO_404 } from "@/conteudo/site";
import { IMAGEM_PADRAO_COMPARTILHAR } from "@/lib/noticias-do-site/compartilhar";

/** O nome por extenso, no título da Home e na prévia do link dela. */
export const NOME_DO_SITE = "SINTRAVC · Sindicato dos Rodoviários de Vitória da Conquista";

/** O que toda prévia do link repete: o layout usa, e cada `openGraph` de página espalha (ele substitui o do layout). */
export const OPEN_GRAPH_DO_SITE = { siteName: "SINTRAVC", locale: "pt_BR" } as const;

/** A imagem padrão da prévia (logo sobre o marinho), no formato do Open Graph. */
export const IMAGEM_DE_COMPARTILHAR = {
  url: IMAGEM_PADRAO_COMPARTILHAR.caminho,
  width: IMAGEM_PADRAO_COMPARTILHAR.largura,
  height: IMAGEM_PADRAO_COMPARTILHAR.altura,
  alt: "SINTRAVC",
};

/**
 * Título, descrição, endereço canônico e prévia do link (Open Graph e X) de uma página do site
 * (RNF08, E75). Notícia e documento aberto montam os seus (capa e linha fina, P4). Sem `titulo`, é a
 * Home. Sem `caminho`, não há canônico (a 404).
 */
export function metadadosDaPagina({
  titulo,
  descricao,
  caminho,
}: {
  titulo?: string;
  descricao: string;
  caminho?: string;
}): Metadata {
  const tituloCompleto = titulo ? `${titulo} · SINTRAVC` : NOME_DO_SITE;
  return {
    title: titulo ?? { absolute: NOME_DO_SITE },
    description: descricao,
    ...(caminho ? { alternates: { canonical: caminho } } : {}),
    openGraph: {
      ...OPEN_GRAPH_DO_SITE,
      type: "website",
      title: tituloCompleto,
      description: descricao,
      ...(caminho ? { url: caminho } : {}),
      images: [IMAGEM_DE_COMPARTILHAR],
    },
    twitter: { card: "summary_large_image", title: tituloCompleto, description: descricao, images: [IMAGEM_DE_COMPARTILHAR.url] },
  };
}

/** A página 404 (e a notícia ou o documento que não existe). O Next já põe o noindex em toda resposta 404. */
export const metadadosDa404 = () => metadadosDaPagina({ titulo: ERRO_404.titulo, descricao: ERRO_404.texto });
