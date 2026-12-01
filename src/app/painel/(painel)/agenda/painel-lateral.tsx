"use client";

import * as React from "react";

import { useTelaGrande } from "@/components/painel/use-tela-grande";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Drawer, DrawerBody, DrawerContent, DrawerHeader } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";

/**
 * O painel de formulário da Agenda, igual ao de Serviços (E66, E50): no computador, preso à direita com a
 * altura da tela; abaixo de lg, a folha de baixo com os botões fixos embaixo. Ao fechar, o foco volta para
 * quem abriu (se ainda estiver na tela).
 */
export function PainelLateral({
  aberto,
  aoMudar,
  titulo,
  descricao,
  origem,
  aoEnviar,
  botoes,
  children,
}: {
  aberto: boolean;
  aoMudar: (aberto: boolean) => void;
  titulo: string;
  descricao?: string;
  origem?: React.RefObject<HTMLElement | null>;
  aoEnviar: () => void;
  botoes: React.ReactNode;
  children: React.ReactNode;
}) {
  const grande = useTelaGrande();
  const devolverFoco = (e: Event) => {
    if (origem?.current?.isConnected) {
      e.preventDefault();
      origem.current.focus();
    }
  };
  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    aoEnviar();
  };

  if (grande) {
    return (
      <Dialog open={aberto} onOpenChange={aoMudar}>
        <DialogContent
          onCloseAutoFocus={devolverFoco}
          className={cn(
            "top-0 right-0 left-auto h-dvh max-h-dvh w-full max-w-[560px] translate-x-0 translate-y-0 rounded-none border-y-0 border-r-0",
            "data-[state=closed]:zoom-out-100 data-[state=closed]:slide-out-to-right data-[state=open]:zoom-in-100 data-[state=open]:slide-in-from-right motion-reduce:animate-none",
          )}
        >
          <DialogHeader titulo={titulo} descricao={descricao} />
          <form onSubmit={enviar} noValidate className="flex min-h-0 flex-1 flex-col">
            <DialogBody className="flex-1">{children}</DialogBody>
            <DialogFooter>{botoes}</DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open={aberto} onOpenChange={aoMudar} repositionInputs={false}>
      <DrawerContent>
        <DrawerHeader titulo={titulo} descricao={descricao} />
        <form onSubmit={enviar} noValidate className="flex min-h-0 flex-col">
          <DrawerBody className="gap-[18px] px-5 pt-2">{children}</DrawerBody>
          <div className="flex gap-3 border-t border-borda-padrao px-5 py-3">{botoes}</div>
        </form>
      </DrawerContent>
    </Drawer>
  );
}
