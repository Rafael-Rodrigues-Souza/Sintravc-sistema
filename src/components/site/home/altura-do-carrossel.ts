/**
 * A altura da seção do carrossel da Home (E63), em px: medidas de layout, não regra (ficam no código,
 * como no E62). A seção vai do fim do topo até `sobra` antes do fim da janela, entre `minimo` e
 * `maximo`; antes de o React medir o topo, vale o que o script da moldura mediu
 * (MEDIR_O_TOPO, E83) ou, se ele falhar, a `reservaDoTopo`. O componente e o e2e leem daqui.
 */
export const ALTURA_DO_CARROSSEL = { minimo: 520, maximo: 960, sobra: 88, reservaDoTopo: 150 } as const;

/** O `min-height` da seção, com o topo medido (ou a reserva, antes de medir). */
export function alturaMinimaDoCarrossel(topo: number | null): string {
  const { minimo, maximo, sobra, reservaDoTopo } = ALTURA_DO_CARROSSEL;
  return `clamp(${minimo}px, calc(100svh - ${topo === null ? `var(--topo-do-carrossel, ${reservaDoTopo}px)` : `${topo}px`} - ${sobra}px), ${maximo}px)`;
}

/**
 * Script da moldura do site, logo antes do conteúdo (E83): guarda onde o topo termina antes da primeira pintura, para
 * a Home já chegar na altura final, com ou sem a faixa de comunicado. Depois, quem mede é o carrossel.
 */
export const MEDIR_O_TOPO =
  'document.documentElement.style.setProperty("--topo-do-carrossel",Math.round(document.currentScript.previousElementSibling.getBoundingClientRect().bottom+scrollY)+"px")';
