"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const ABAS = [
  { href: "/painel/agenda", rotulo: "Agenda" },
  { href: "/painel/agenda/pessoas", rotulo: "Pessoas atendidas" },
  { href: "/painel/agenda/bloqueios", rotulo: "Bloqueios" },
  { href: "/painel/agenda/relatorios", rotulo: "Relatórios" },
] as const;

/**
 * As abas da área Agendamentos (E67; Figma 190:25249, com as abas da Fase 1): uma linha que rola de lado
 * no celular, se precisar (E50). O sublinhado amarelo marca a aba atual, como no Figma. A aba Bloqueios (E68)
 * só aparece para quem bloqueia em algum serviço; o cadastro de uma pessoa fica na aba Pessoas atendidas.
 * A aba Relatórios (E69) aparece para quem abre os relatórios (o ATD vê só os seus serviços).
 */
export function AbasDaAgenda({ verBloqueios, verRelatorios }: { verBloqueios: boolean; verRelatorios: boolean }) {
  const caminho = usePathname();
  return (
    <nav aria-label="Seções de Agendamentos" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:px-0">
      <ul className="flex min-w-max gap-6 border-b border-borda-padrao">
        {ABAS.filter((aba) => (verBloqueios || aba.href !== "/painel/agenda/bloqueios") && (verRelatorios || aba.href !== "/painel/agenda/relatorios")).map((aba) => {
          const atual = aba.href === "/painel/agenda" ? caminho === aba.href : caminho.startsWith(aba.href);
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
