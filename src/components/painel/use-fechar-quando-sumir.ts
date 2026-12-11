"use client";

import { useEffect } from "react";

/**
 * Fecha as folhas quando o elemento some da tela. Com a barra de baixo (lg:hidden), é a tela passar a
 * ter o menu lateral (girar o tablet sem recarregar, E48): o corte vem só da classe, sem repetir o lg.
 */
export function useFecharQuandoSumir(elemento: React.RefObject<HTMLElement | null>, fechar: () => void) {
  useEffect(() => {
    const el = elemento.current;
    if (!el) return;
    const observador = new ResizeObserver(() => {
      if (el.getClientRects().length === 0) fechar();
    });
    observador.observe(el);
    return () => observador.disconnect();
  }, [elemento, fechar]);
}
