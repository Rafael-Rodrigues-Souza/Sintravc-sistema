/**
 * O `sizes` de cada lugar do site com imagem da Mídia (E71): a largura em que a imagem aparece, para o
 * navegador escolher a cópia WebP do srcset. Muda junto com o CSS do lugar.
 */
export const TAMANHO_DA_IMAGEM = {
  /** Carrossel da Home: a largura toda. */
  carrossel: "100vw",
  /** Destaque de Notícias e topo do Rádio Chofer: até a largura do conteúdo. */
  largo: "(min-width: 1280px) 1280px, 100vw",
  /** Capa e imagens do corpo da notícia aberta: a coluna do texto. */
  materia: "(min-width: 860px) 820px, 100vw",
  /** Cartão na grade (notícia, episódio): 1 coluna no celular, 2 no tablet, 3 no computador. */
  cartao: "(min-width: 1024px) 420px, (min-width: 640px) 50vw, 100vw",
  /** A notícia mais recente da Home, em cartão grande. */
  principalDaHome: "(min-width: 1024px) 560px, 100vw",
  /** O player do último programa na Home. */
  playerDaHome: "(min-width: 1024px) 660px, 100vw",
  /** Últimas notícias da Home. */
  miniaturaDaLista: "(min-width: 1024px) 132px, 96px",
  /** Mais lidas. */
  miniaturaMaisLidas: "84px",
  /** Notícias recentes em Comunicados. */
  miniaturaComunicados: "64px",
  /** Logo do parceiro em Benefícios. */
  logoDoParceiro: "56px",
} as const;
