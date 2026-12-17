"use client";

import { DropdownMenu } from "radix-ui";

import { CLASSE_DA_OPCAO, CLASSE_DO_GRUPO, IconeDoTema, MarcadorDoTema, useAlternarTema } from "@/components/site/alternar-tema-site";
import { cn } from "@/lib/utils";

/**
 * O sol e a lua do site dentro do menu da conta do painel (E78): os botões viram itens do menu, para as setas
 * chegarem neles. Fica fora do `alternar-tema-site.tsx` para o menu suspenso não ir para o site (#101, E87).
 */
export function TemaNoMenu() {
  const { montado, resolvedTheme, grupoRef, trocar, opcoes } = useAlternarTema();
  return (
    <DropdownMenu.RadioGroup aria-label="Tema" value={montado ? resolvedTheme : undefined} onValueChange={trocar} ref={grupoRef} className={CLASSE_DO_GRUPO}>
      <MarcadorDoTema />
      {opcoes.map((o) => (
        // O menu continua aberto: a pessoa vê o tema mudar.
        <DropdownMenu.RadioItem key={o.valor} value={o.valor} aria-label={o.rotulo} onSelect={(e) => e.preventDefault()} className={cn(CLASSE_DA_OPCAO, o.destaque)}>
          <IconeDoTema parte={o.parte} icone={o.icone} />
        </DropdownMenu.RadioItem>
      ))}
    </DropdownMenu.RadioGroup>
  );
}
