"use client";

import { useRef } from "react";

import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Drawer, DrawerBody, DrawerContent, DrawerHeader } from "@/components/ui/drawer";

/**
 * Formulário do menu da conta (E78, E98): janela no computador, folha inferior no celular (E50). O estado
 * que não pode se perder fica em quem usa: ao girar o tablet, a janela vira folha e o corpo é recriado.
 */
export function JanelaDaConta({
  grande,
  focoInicial,
  titulo,
  descricao,
  aberto,
  travada,
  aoMudar,
  aoEnviar,
  rodape,
  children,
}: {
  /** De useTelaGrande(), lido por quem já está na tela: ao abrir, não pisca a janela no lugar da folha. */
  grande: boolean;
  /**
   * O id do primeiro campo, que recebe o foco no computador (no celular, o teclado só sobe com o toque).
   * Não use autoFocus: ele age antes de a janela ver de onde o foco veio.
   */
  focoInicial: string;
  titulo: string;
  descricao: string;
  aberto: boolean;
  /** Enviando, ou com algo que só aparece uma vez: X, Esc, clique fora e arrastar não fecham. */
  travada: boolean;
  aoMudar: (aberto: boolean) => void;
  aoEnviar: (e: React.FormEvent<HTMLFormElement>) => void;
  rodape: React.ReactNode;
  children: React.ReactNode;
}) {
  // O Radix só devolve o foco ao DialogTrigger, e esta janela é aberta pelo menu.
  const voltarPara = useRef<Element | null>(null);

  if (grande) {
    return (
      <Dialog open={aberto} onOpenChange={travada ? undefined : aoMudar}>
        <DialogContent
          className="max-w-[480px]"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            voltarPara.current = document.activeElement;
            document.getElementById(focoInicial)?.focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (voltarPara.current instanceof HTMLElement) voltarPara.current.focus();
          }}
        >
          <DialogHeader titulo={titulo} descricao={descricao} semFechar={travada} />
          <form onSubmit={aoEnviar} noValidate className="flex min-h-0 flex-col">
            <DialogBody>{children}</DialogBody>
            <DialogFooter>{rodape}</DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open={aberto} onOpenChange={aoMudar} dismissible={!travada} repositionInputs={false}>
      <DrawerContent>
        <DrawerHeader titulo={titulo} descricao={descricao} />
        <form onSubmit={aoEnviar} noValidate className="flex min-h-0 flex-col">
          <DrawerBody className="gap-[18px] px-5 pt-2">{children}</DrawerBody>
          <div className="flex gap-3 border-t border-borda-padrao px-5 py-3 *:flex-1">{rodape}</div>
        </form>
      </DrawerContent>
    </Drawer>
  );
}
