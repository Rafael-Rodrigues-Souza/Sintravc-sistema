"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const ABAS = [
  { href: "/painel/agenda", rotulo: "Agenda" },
  { href: "/painel/agenda/pessoas", rotulo: "Pessoas atendidas" },
] as const;

/**
 * As abas da área Agendamentos (E67; Figma 190:25249, com as abas da Fase 1): uma linha que rola de lado
 * no celular, se precisar (E50). O sublinhado amarelo marca a aba atual, como no Figma.
 */
export function AbasDaAgenda() {
  const caminho = usePathname();
  return (
    <nav aria-label="Seções de Agendamentos" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:px-0">
      <ul className="flex min-w-max gap-6 border-b border-borda-padrao">
        {ABAS.map((aba) => {
          const atual = caminho === aba.href;
          return (
            <li key={aba.href}>
              <Link
                href={aba.href}
                aria-current={atual ? "page" : undefined}
                className={cn(
                  "-mb-px flex min-h-11 items-center border-b-[3px] texto-navegacao whitespace-nowrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                  atual ? "border-destaque-amarelo font-semibold text-texto-primario" : "border-transparent text-texto-secundario hover:text-texto-primario",
                )}
              >
                {aba.rotulo}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
