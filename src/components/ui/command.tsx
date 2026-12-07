"use client";

import { Command as CommandPrimitive } from "cmdk";
import { Search } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Command do shadcn/ui (sobre o cmdk), no estilo do painel 2.0: tokens, Barlow e cantos de 20 px. É a
 * busca global do Ctrl K (RF33, E74), que não tem tela no Figma.
 */
function Command({ className, ...props }: React.ComponentProps<typeof CommandPrimitive>) {
  return <CommandPrimitive className={cn("flex h-full w-full flex-col overflow-hidden bg-fundo-superficie text-texto-primario", className)} {...props} />;
}

function CommandDialog({
  titulo,
  descricao,
  onCloseAutoFocus,
  children,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root> & {
  titulo: string;
  descricao: string;
  onCloseAutoFocus?: React.ComponentProps<typeof DialogPrimitive.Content>["onCloseAutoFocus"];
}) {
  return (
    <DialogPrimitive.Root {...props}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-fundo-sobreposicao data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none" />
        <DialogPrimitive.Content
          onCloseAutoFocus={onCloseAutoFocus}
          className={cn(
            "fixed top-4 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[640px] -translate-x-1/2 flex-col overflow-hidden rounded-[20px] border border-borda-padrao bg-fundo-superficie shadow-xl outline-none sm:top-[12vh]",
            "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none",
          )}
        >
          <DialogPrimitive.Title className="sr-only">{titulo}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">{descricao}</DialogPrimitive.Description>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function CommandInput({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <div className="flex items-center gap-3 border-b border-borda-padrao px-5">
      <Search aria-hidden className="size-5 shrink-0 text-texto-secundario" />
      <CommandPrimitive.Input
        className={cn("h-14 w-full min-w-0 bg-transparent texto-corpo text-texto-primario outline-none placeholder:text-texto-terciario", className)}
        {...props}
      />
    </div>
  );
}

function CommandList({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.List>) {
  return <CommandPrimitive.List className={cn("max-h-[min(420px,calc(100dvh-8rem))] overflow-y-auto overscroll-contain p-2", className)} {...props} />;
}

function CommandEmpty(props: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return <CommandPrimitive.Empty className="px-4 py-8 text-center texto-pequeno text-texto-secundario" {...props} />;
}

function CommandGroup({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      className={cn("py-1 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:texto-etiqueta [&_[cmdk-group-heading]]:text-texto-secundario [&_[cmdk-group-heading]]:uppercase", className)}
      {...props}
    />
  );
}

function CommandItem({ className, ...props }: React.ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      className={cn(
        "flex min-h-11 cursor-pointer items-center gap-3 rounded-[12px] px-3 py-2 outline-none select-none data-[selected=true]:bg-destaque-azul-suave data-[selected=true]:text-destaque-azul",
        className,
      )}
      {...props}
    />
  );
}

export { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList };
