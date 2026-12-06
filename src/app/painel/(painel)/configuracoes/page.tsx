import type { Metadata } from "next";
import Link from "next/link";

import { exigirArea } from "@/lib/acesso/sessao-da-equipe";
import { listarCategoriasComUsos } from "@/lib/categorias";
import { lerConfigSiteParaEditar } from "@/lib/config-site/gravar";
import { lerParametro } from "@/lib/parametros";
import { cn } from "@/lib/utils";

import { AbaCategorias } from "./aba-categorias";
import { AbaRegras } from "./aba-regras";
import { AbaSite } from "./aba-site";

export const metadata: Metadata = { title: "Configurações" };

const ABAS = [
  { aba: "site", nome: "Site" },
  { aba: "categorias", nome: "Categorias" },
  { aba: "regras", nome: "Regras de segurança" },
] as const;
type Aba = (typeof ABAS)[number]["aba"];

/**
 * Configurações (US30, RF53–RF55; Figma 167:18333, 117:3030 e 117:3453). ADM e ADM Comunicação
 * (RN08). Abas pelo endereço (`?aba=`); sem frame mobile, segue o E50.
 */
export default async function PaginaConfiguracoes({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const { quem } = await exigirArea("configuracoes");
  const pedida = (await searchParams).aba;
  const aba: Aba = ABAS.some((a) => a.aba === pedida) ? (pedida as Aba) : "site";

  return (
    <div className="flex flex-1 flex-col gap-5 px-4 pt-5 pb-12 lg:gap-6 lg:px-10 lg:pt-8">
      <header className="flex min-w-0 flex-col gap-1.5">
        <h1 className="texto-titulo-card-grande text-texto-primario">Configurações</h1>
        <p className="hidden max-w-[720px] texto-corpo text-texto-secundario lg:block">
          Dados do site, categorias e regras de segurança. Só os administradores acessam esta área.
        </p>
      </header>

      <nav aria-label="Partes das Configurações" className="-mx-4 flex gap-6 overflow-x-auto border-b border-borda-padrao px-4 [scrollbar-width:none] lg:mx-0 lg:px-0">
        {ABAS.map((a) => (
          <Link
            key={a.aba}
            href={a.aba === "site" ? "/painel/configuracoes" : `/painel/configuracoes?aba=${a.aba}`}
            aria-current={a.aba === aba ? "page" : undefined}
            className={cn(
              "alvo-toque -mb-px flex min-w-11 shrink-0 items-center justify-center border-b-2 py-3 whitespace-nowrap texto-navegacao outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
              a.aba === aba ? "border-destaque-amarelo text-texto-primario" : "border-transparent text-texto-secundario hover:text-texto-primario",
            )}
          >
            {a.nome}
          </Link>
        ))}
      </nav>

      {aba === "site" ? <AbaSite inicial={await lerConfigSiteParaEditar({ quem })} /> : null}
      {aba === "categorias" ? <AbaCategorias categorias={await listarCategoriasComUsos({ quem })} /> : null}
      {aba === "regras" ? (
        <AbaRegras tentativas={await lerParametro("equipe.tentativas_login")} bloqueioMinutos={await lerParametro("equipe.bloqueio_minutos")} />
      ) : null}
    </div>
  );
}
