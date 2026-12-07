import { Megaphone, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { forbidden, redirect } from "next/navigation";
import { Suspense } from "react";

import {
  ComunicadoNoAr,
  ContadoresDosEstados,
  CriarRapidamente,
  EditadosRecentemente,
  PrecisaDeAtencao,
  ProximasPublicacoes,
} from "@/components/painel/visao-geral/blocos";
import { EsqueletoDaVisaoGeral } from "@/components/painel/visao-geral/esqueleto";
import { Button } from "@/components/ui/button";
import { sessaoDaEquipe, type PessoaLogada } from "@/lib/acesso/sessao-da-equipe";
import { comunicadosNoAr } from "@/lib/comunicados/faixa";
import { pode } from "@/lib/permissoes";
import { itensDoMenu } from "@/lib/permissoes/menu";
import { contadoresPorEstado, editadosRecentes, proximasPublicacoes } from "@/lib/visao-geral/resumo";
import { tarefasDeAtencao } from "@/lib/visao-geral/tarefas";
import { diaPorExtenso, saudacao } from "@/lib/visao-geral/textos";

export const metadata: Metadata = { title: "Visão geral" };

/**
 * Visão geral (RF32, US20, E74; Figma 109:673 e M 119:3528). Quem não tem a Visão geral (ATD e ADM
 * Atendimento) vai para a 1ª área que pode abrir. “Precisa de atenção” é calculado a cada abertura.
 */
export default async function PaginaVisaoGeral() {
  const pessoa = await sessaoDaEquipe();
  const itens = itensDoMenu(pessoa.quem).flatMap((g) => g.itens);
  if (!itens.some((i) => i.area === "visao_geral")) {
    if (itens[0]) redirect(itens[0].href);
    forbidden();
  }
  const agora = new Date();
  const podeComunicado = pode(pessoa.quem, "gerenciar", { tipo: "comunicado" });
  const podeNoticia = pode(pessoa.quem, "criar", { tipo: "noticia" });

  return (
    <div className="flex flex-1 flex-col gap-5 px-4 pt-5 pb-12 lg:gap-6 lg:px-10 lg:pt-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="texto-titulo-card-grande text-texto-primario">
            {saudacao(agora)}, {pessoa.nome.split(" ")[0]}
          </h1>
          <p className="texto-corpo text-texto-secundario">
            {diaPorExtenso(agora)}
            <span className="max-lg:hidden">. Veja o que está no ar e o que precisa da sua atenção.</span>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3 max-lg:hidden">
          {podeComunicado ? (
            <Button asChild variant="secundario">
              <Link href="/painel/comunicados?novo=1">
                <Megaphone aria-hidden />
                Novo comunicado
              </Link>
            </Button>
          ) : null}
          {podeNoticia ? (
            <Button asChild>
              <Link href="/painel/conteudos/noticia/nova">
                <Plus aria-hidden />
                Nova notícia
              </Link>
            </Button>
          ) : null}
        </div>
      </header>
      <Suspense fallback={<EsqueletoDaVisaoGeral />}>
        <Resumo pessoa={pessoa} agora={agora} podeComunicado={podeComunicado} />
      </Suspense>
    </div>
  );
}

async function Resumo({ pessoa, agora, podeComunicado }: { pessoa: PessoaLogada; agora: Date; podeComunicado: boolean }) {
  const deps = { quem: pessoa.quem, agora };
  const [comunicados, contadores, tarefas, recentes, proximas] = await Promise.all([
    podeComunicado ? comunicadosNoAr(agora) : [],
    contadoresPorEstado(deps),
    tarefasDeAtencao(deps),
    editadosRecentes(deps),
    proximasPublicacoes(deps),
  ]);
  return (
    <>
      <ComunicadoNoAr comunicados={comunicados} agora={agora} podeGerenciar={podeComunicado} />
      <ContadoresDosEstados c={contadores} agora={agora} />
      <div className="grid gap-5 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <div className="flex min-w-0 flex-col gap-5 lg:gap-6">
          <PrecisaDeAtencao tarefas={tarefas} />
          <EditadosRecentemente itens={recentes} agora={agora} />
        </div>
        <div className="flex min-w-0 flex-col gap-5 lg:gap-6">
          <CriarRapidamente podeCriarDocumento={pode(pessoa.quem, "criar", { tipo: "documento" })} />
          <ProximasPublicacoes itens={proximas} agora={agora} />
        </div>
      </div>
    </>
  );
}
