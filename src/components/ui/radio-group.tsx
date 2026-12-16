"use client";

import * as React from "react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";

import { cn } from "@/lib/utils";

/** Grupo de opções em cartão (Figma 168:19100: perfil do convite). */
function RadioGroup({ className, ...props }: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  // No toque, vão para a área de toque de um marcador não cobrir a do vizinho (alvo-toque, E48).
  return <RadioGroupPrimitive.Root data-slot="radio-group" className={cn("flex flex-col gap-2.5 pointer-coarse:vao-toque-5", className)} {...props} />;
}

/** Marcador de 20 px: borda forte; marcado, azul com o ponto no meio. */
function RadioGroupItem({ className, ...props }: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-item"
      className={cn(
        "alvo-toque flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-borda-forte bg-fundo-superficie outline-none transition-colors",
        "focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "data-[state=checked]:border-destaque-azul disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator data-slot="radio-group-indicator" className="size-2.5 animate-in rounded-full bg-destaque-azul fade-in-0 zoom-in-90" />
    </RadioGroupPrimitive.Item>
  );
}

export { RadioGroup, RadioGroupItem };
