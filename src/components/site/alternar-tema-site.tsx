"use client";

import { useTheme } from "next-themes";
import { DropdownMenu } from "radix-ui";
import { useSyncExternalStore } from "react";

import { IconeFigma } from "@/components/icone-figma";
import { cn } from "@/lib/utils";

const semInscricao = () => () => {};

/**
 * Alternar tema do cabeçalho desktop (Figma 295:51139): sol e lua lado a lado, com a opção atual
 * em destaque. O destaque segue a classe `dark` (sem piscar); o `aria-pressed` vem depois de montar.
 * Até o primeiro clique vale o tema do aparelho (`defaultTheme="system"`); depois, a escolha fica no navegador.
 * `noMenu`: dentro do menu da conta do painel (E78), os botões viram itens do menu, para as setas chegarem neles.
 */
export function AlternarTemaSite({ noMenu = false }: { noMenu?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  const montado = useSyncExternalStore(semInscricao, () => true, () => false);
  const escuro = montado && resolvedTheme === "dark";
  const opcao =
    "flex size-[34px] items-center pointer-coarse:size-11 justify-center rounded-full text-texto-secundario outline-none focus-visible:ring-[3px] focus-visible:ring-ring data-[highlighted]:ring-[3px] data-[highlighted]:ring-ring";
  const opcoes = [
    { valor: "light", rotulo: "Tema claro", icone: "/site/icone-sol.svg", ativa: !escuro, destaque: "not-dark:bg-fundo-superficie not-dark:text-texto-primario not-dark:shadow-[0_1px_3px_rgba(0,0,0,0.12)]" },
    { valor: "dark", rotulo: "Tema escuro", icone: "/site/icone-lua.svg", ativa: escuro, destaque: "dark:bg-fundo-superficie dark:text-texto-primario dark:shadow-[0_1px_3px_rgba(0,0,0,0.12)]" },
  ];
  const grupo = "flex items-center gap-0.5 rounded-full border border-borda-padrao bg-fundo-superficie-alt p-1";

  if (noMenu) {
    return (
      <DropdownMenu.RadioGroup aria-label="Tema" value={montado ? resolvedTheme : undefined} onValueChange={setTheme} className={grupo}>
        {opcoes.map((o) => (
          // O menu continua aberto: a pessoa vê o tema mudar.
          <DropdownMenu.RadioItem key={o.valor} value={o.valor} aria-label={o.rotulo} onSelect={(e) => e.preventDefault()} className={cn(opcao, o.destaque)}>
            <IconeFigma src={o.icone} tamanho={18} />
          </DropdownMenu.RadioItem>
        ))}
      </DropdownMenu.RadioGroup>
    );
  }

  return (
    <div role="group" aria-label="Tema" className={grupo}>
      {opcoes.map((o) => (
        <button key={o.valor} type="button" aria-label={o.rotulo} aria-pressed={montado ? o.ativa : undefined} onClick={() => setTheme(o.valor)} className={cn(opcao, o.destaque)}>
          <IconeFigma src={o.icone} tamanho={18} />
        </button>
      ))}
    </div>
  );
}
