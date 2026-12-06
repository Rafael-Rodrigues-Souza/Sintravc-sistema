import type { NoticiaParaLer } from "@/components/site/noticia-aberta";
import type { ImagemDoSite } from "@/lib/armazenamento";

import { contarPalavras, tempoDeLeitura } from "./corpo";
import { ASSINATURA_PADRAO, type DadosNoticia } from "./dados";

/**
 * Monta o que a notícia aberta mostra a partir dos dados (cópia de trabalho na prévia, retrato no
 * ar no site). A prévia do painel (#9) e a página pública (#15, E59) usam a mesma montagem.
 */
export function noticiaParaLer(
  dados: DadosNoticia,
  extras: {
    categoria: string | null;
    publicadoEm: Date | null;
    atualizadoEm: Date | null;
    /** Endereço público de cada arquivo da Mídia (capa e anexos). */
    enderecoDe: Map<string, string>;
    /** No site, a capa com as cópias WebP (E71); a prévia do painel usa o original. */
    imagemDe?: Map<string, ImagemDoSite>;
  },
): NoticiaParaLer {
  const url = dados.capaMidiaId ? extras.enderecoDe.get(dados.capaMidiaId) : undefined;
  const capa = dados.capaMidiaId ? (extras.imagemDe?.get(dados.capaMidiaId) ?? (url ? { url } : undefined)) : undefined;
  return {
    titulo: dados.titulo || "Notícia sem manchete",
    linhaFina: dados.linhaFina,
    lide: dados.lide,
    corpo: dados.corpo,
    capa: capa ? { ...capa, alt: dados.capaAlt, legenda: dados.capaLegenda } : null,
    categoria: extras.categoria,
    assinatura: dados.assinatura || ASSINATURA_PADRAO,
    local: dados.local,
    publicadoEm: extras.publicadoEm,
    atualizadoEm: extras.atualizadoEm,
    minutosDeLeitura: Math.max(1, tempoDeLeitura(contarPalavras(dados.corpo))),
    palavrasChave: dados.palavrasChave,
    links: dados.links
      .filter((l) => l.visivel)
      .map((l) => ({ tipo: l.tipo, titulo: l.titulo, href: l.midiaId ? (extras.enderecoDe.get(l.midiaId) ?? "") : (l.url ?? "") }))
      .filter((l) => l.href),
  };
}
