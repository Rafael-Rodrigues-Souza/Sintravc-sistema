"use client";

import { useTheme } from "next-themes";
import { useRef, useSyncExternalStore } from "react";

import { IconeFigma } from "@/components/icone-figma";
import { temaEmTroca, trocarTema } from "@/components/movimento";
import { cn } from "@/lib/utils";

const semInscricao = () => () => {};

/**
 * O que o sol e a lua do site e do menu da conta do painel (E78) têm em comum. O menu do painel fica em
 * `painel/tema-no-menu.tsx`, para o menu suspenso não ir para o JavaScript do site (#101, E87).
 */
export function useAlternarTema() {
  const { resolvedTheme, setTheme } = useTheme();
  const montado = useSyncExternalStore(semInscricao, () => true, () => false);
  const escuro = montado && resolvedTheme === "dark";
  const grupoRef = useRef<HTMLDivElement>(null);
  const trocar = (valor: string) => {
    // O tema que já está ativo também fica guardado: depois disso, o aparelho não manda mais (E78). Com uma troca
    // pendente, o resolvedTheme ainda é o de antes: o clique entra na fila, senão a troca pendente o desfaria.
    if (valor === resolvedTheme && !temaEmTroca()) setTheme(valor);
    else trocarTema(grupoRef.current, () => setTheme(valor));
  };
  const opcoes = [
    { valor: "light", rotulo: "Tema claro", icone: "/site/icone-sol.svg", ativa: !escuro, parte: "sol", destaque: "not-dark:text-texto-primario" },
    { valor: "dark", rotulo: "Tema escuro", icone: "/site/icone-lua.svg", ativa: escuro, parte: "lua", destaque: "dark:text-texto-primario" },
  ];
  return { montado, resolvedTheme, grupoRef, trocar, opcoes };
}

export const CLASSE_DA_OPCAO =
  "relative flex size-[34px] items-center pointer-coarse:size-11 justify-center rounded-full text-texto-secundario outline-none focus-visible:ring-[3px] focus-visible:ring-ring data-[highlighted]:ring-[3px] data-[highlighted]:ring-ring";
export const CLASSE_DO_GRUPO = "relative flex items-center gap-0.5 rounded-full border border-borda-padrao bg-fundo-superficie-alt p-1";

/** O destaque é um só e muda de lado: na troca, ele desliza. */
export function MarcadorDoTema() {
  return (
    <span
      aria-hidden
      data-tema-parte="marcador"
      className="absolute top-1 left-1 size-[34px] rounded-full bg-fundo-superficie shadow-[0_1px_3px_rgba(0,0,0,0.12)] pointer-coarse:size-11 dark:translate-x-[calc(100%+2px)]"
    />
  );
}

export function IconeDoTema({ parte, icone }: { parte: string; icone: string }) {
  return <span data-tema-parte={parte} className="flex"><IconeFigma src={icone} tamanho={18} /></span>;
}

/**
 * Alternar tema do cabeçalho desktop (Figma 295:51139): sol e lua lado a lado, com a opção atual
 * em destaque. O destaque segue a classe `dark` (sem piscar); o `aria-pressed` vem depois de montar.
 * Até o primeiro clique vale o tema do aparelho (`defaultTheme="system"`); depois, a escolha fica no navegador.
 */
export function AlternarTemaSite() {
  const { montado, grupoRef, trocar, opcoes } = useAlternarTema();
  return (
    <div role="group" aria-label="Tema" ref={grupoRef} className={CLASSE_DO_GRUPO}>
      <MarcadorDoTema />
      {opcoes.map((o) => (
        <button key={o.valor} type="button" aria-label={o.rotulo} aria-pressed={montado ? o.ativa : undefined} onClick={() => trocar(o.valor)} className={cn(CLASSE_DA_OPCAO, o.destaque)}>
          <IconeDoTema parte={o.parte} icone={o.icone} />
        </button>
      ))}
    </div>
  );
}
