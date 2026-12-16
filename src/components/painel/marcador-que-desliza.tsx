"use client";

import * as React from "react";

/**
 * O destaque da opção escolhida num grupo de botões com `aria-pressed`: desliza de uma para a outra (E83).
 * Vai como primeiro filho do grupo, que precisa ser `relative`; a aparência vem de `className`. Acompanha a
 * largura das opções; a primeira posição e as mudanças de tamanho entram sem animar.
 */
export function MarcadorQueDesliza({ ativo, className }: { ativo: string; className: string }) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const anterior = React.useRef<string | null>(null);
  React.useLayoutEffect(() => {
    const marcador = ref.current!;
    const grupo = marcador.parentElement!;
    const posicionar = (animar: boolean) => {
      const opcao = grupo.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!opcao) return;
      marcador.style.transitionDuration = animar ? "" : "0s";
      marcador.style.width = `${opcao.offsetWidth}px`;
      marcador.style.translate = `${opcao.offsetLeft}px`;
    };
    posicionar(anterior.current !== null && anterior.current !== ativo);
    anterior.current = ativo;
    let primeiro = true;
    const tamanho = new ResizeObserver(() => {
      // O primeiro aviso vem só por começar a observar: não corta a animação que acabou de sair.
      if (primeiro) primeiro = false;
      else posicionar(false);
    });
    tamanho.observe(grupo);
    return () => tamanho.disconnect();
  }, [ativo]);
  return (
    <span
      ref={ref}
      aria-hidden
      className={`pointer-events-none absolute left-0 transition-[translate,width] duration-(--tempo-medio) ease-(--curva-mover) motion-reduce:transition-none ${className}`}
    />
  );
}
