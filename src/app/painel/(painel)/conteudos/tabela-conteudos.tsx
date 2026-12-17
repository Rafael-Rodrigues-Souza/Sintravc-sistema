"use client";

import { Archive, Eye, EyeOff, FileText, FolderClosed, MoreHorizontal, Pencil, Scale, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { AcaoDoMenu } from "@/lib/conteudos/acoes-disponiveis";
import type { CorDaCategoria } from "@/lib/categorias/regras";
import type { EstadoConteudo, TipoConteudo } from "@/lib/conteudos/listar";
import type { SeloDeVigencia } from "@/lib/documentos/selo";
import { cn } from "@/lib/utils";

import { ConfirmarAcao, MenuDeAcoes, type Alvo, type ItemExtraDoMenu, type PedidoDeAcao } from "./ciclo-de-vida";
import { SeloCategoria } from "@/components/selo-categoria";

import { SeloEstado, SeloVigencia } from "./selos";

/** Uma linha da lista, já com os textos prontos (datas no horário da Bahia, feitas no servidor). */
export type LinhaDaTabela = {
  id: string;
  tipo: TipoConteudo;
  titulo: string;
  semTitulo: boolean;
  estado: EstadoConteudo;
  categoria: { nome: string; cor: CorDaCategoria } | null;
  autorNome: string;
  noSite: string;
  /** A linha de data do cartão no celular (Figma M 120:3650). */
  resumo: string;
  atualizado: string;
  hrefEditor: string | null;
  hrefRapida: string | null;
  /** O que o menu ⋯ oferece (acoesDisponiveis, conferido de novo no servidor). */
  acoes: AcaoDoMenu[];
  /** Edital e acordo: selo calculado pelas datas, separado do estado (C2, E46). */
  seloVigencia?: SeloDeVigencia | null;
  /** Quem só vê o documento (Comunicação, RF42): "Abrir" em vez de "Editar". */
  somenteVer?: boolean;
};

const NOME_DO_TIPO: Record<TipoConteudo, { rotulo: string; icone: typeof FileText }> = {
  noticia: { rotulo: "Notícia", icone: FileText },
  edital: { rotulo: "Edital", icone: FolderClosed },
  acordo: { rotulo: "Acordo", icone: Scale },
};

/** Do lg ao 2xl, a coluna Ações mostra só o ⋯ (#51): estes ícones somem e entram como itens do menu. */
const SO_FORA_DO_MEIO = "lg:max-2xl:hidden";
const SO_NO_MEIO = "max-lg:hidden 2xl:hidden";

const BOTAO_ICONE =
  "ao-apertar alvo-toque inline-flex size-9 items-center justify-center rounded-[10px] text-texto-secundario outline-none hover:bg-fundo-superficie-alt hover:text-texto-primario focus-visible:ring-[3px] focus-visible:ring-ring";

/**
 * Tabela de Conteúdos (RF35, Figma 110:845): seleção em lote com a barra "N itens selecionados"
 * (Ocultar, Arquivar, Limpar seleção) e o menu ⋯ de cada linha. A seleção vale só para a página
 * que está na tela e se limpa ao mudar de aba, filtro ou página (a página monta a tabela de novo)
 * e com Esc. Na aba Arquivados não há seleção: cada item tem "Restaurar como rascunho".
 * Abaixo do lg (celular e tablet em pé, E49), cada linha vira um cartão como no Figma M 120:3650:
 * tipo e estado em cima, título com as ações e a linha de data. A caixa de seleção continua no cartão
 * (o Figma não a desenha, mas a seleção em lote é do RF35; ver correcoes-figma.md).
 */
export function TabelaConteudos({
  linhas,
  arquivados,
  rodape,
}: {
  linhas: LinhaDaTabela[];
  arquivados: boolean;
  rodape: React.ReactNode;
}) {
  const router = useRouter();
  const [selecionados, setSelecionados] = React.useState<Set<string>>(() => new Set());
  const [pedido, setPedido] = React.useState<PedidoDeAcao | null>(null);
  const comSelecao = !arquivados;

  React.useEffect(() => {
    if (selecionados.size === 0) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !pedido) setSelecionados(new Set());
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [selecionados.size, pedido]);

  const alvo = (l: LinhaDaTabela): Alvo => ({ id: l.id, titulo: l.titulo, acoes: l.acoes });
  const marcados = linhas.filter((l) => selecionados.has(l.id));
  const todos = linhas.length > 0 && marcados.length === linhas.length;
  const marcar = (id: string, sim: boolean) =>
    setSelecionados((atual) => {
      const novo = new Set(atual);
      if (sim) novo.add(id);
      else novo.delete(id);
      return novo;
    });

  const pedirEmLote = (acao: AcaoDoMenu) => setPedido({ acao, alvos: marcados.map(alvo) });
  const algumAceita = (acao: AcaoDoMenu) => marcados.some((l) => l.acoes.includes(acao));

  return (
    <>
      {comSelecao && marcados.length > 0 ? (
        <section
          aria-label="Ações em lote"
          className="flex flex-col gap-3 rounded-[16px] bg-destaque-azul-suave px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="texto-corpo-destaque text-destaque-azul" aria-live="polite">
            {marcados.length === 1 ? "1 item selecionado" : `${marcados.length} itens selecionados`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secundario" size="pequeno" disabled={!algumAceita("ocultar")} onClick={() => pedirEmLote("ocultar")}>
              <EyeOff aria-hidden />
              Ocultar
            </Button>
            <Button type="button" variant="secundario" size="pequeno" disabled={!algumAceita("arquivar")} onClick={() => pedirEmLote("arquivar")}>
              <Archive aria-hidden />
              Arquivar
            </Button>
            <Button type="button" variant="secundario" size="pequeno" onClick={() => setSelecionados(new Set())}>
              Limpar seleção
            </Button>
          </div>
        </section>
      ) : null}

      <section
        aria-label={arquivados ? "Conteúdos arquivados" : "Lista de conteúdos"}
        className="lg:overflow-hidden lg:rounded-[16px] lg:border lg:border-borda-padrao lg:bg-fundo-superficie"
      >
        <table className="w-full border-collapse text-left max-lg:block">
          <thead className="hidden bg-fundo-superficie-alt lg:table-header-group">
            <tr className="texto-etiqueta text-texto-secundario uppercase">
              {comSelecao ? (
                <th scope="col" className="w-12 py-3.5 pl-5">
                  <Checkbox
                    aria-label="Selecionar todos desta página"
                    checked={todos ? true : marcados.length > 0 ? "indeterminate" : false}
                    onCheckedChange={(sim) => setSelecionados(sim === true ? new Set(linhas.map((l) => l.id)) : new Set())}
                  />
                </th>
              ) : null}
              <th scope="col" className={cn("py-3.5 pr-3 font-[inherit]", comSelecao ? "pl-2" : "pl-5")}>
                Título
              </th>
              <th scope="col" className="px-2 py-3.5 2xl:px-3 font-[inherit]">Tipo</th>
              <th scope="col" className="px-2 py-3.5 2xl:px-3 font-[inherit]">Estado</th>
              {/* “No site” e “Atualizado” numa linha (#48): quem encolhe é o título, até a largura mínima dele (#51). Até o
                  2xl, Tipo, Estado, No site, Atualizado e as ações têm espaçamento menor para o título caber. */}
              <th scope="col" className="hidden px-2 py-3.5 font-[inherit] whitespace-nowrap xl:table-cell 2xl:px-3">No site</th>
              <th scope="col" className="px-2 py-3.5 2xl:px-3 font-[inherit] whitespace-nowrap">Atualizado</th>
              <th scope="col" className="px-3 py-3.5 2xl:px-5 font-[inherit]">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody className="max-lg:flex max-lg:flex-col max-lg:gap-3">
            {linhas.map((linha) => (
              <Linha
                key={linha.id}
                linha={linha}
                comSelecao={comSelecao}
                marcada={selecionados.has(linha.id)}
                aoMarcar={(sim) => marcar(linha.id, sim)}
                aoPedir={(acao) => setPedido({ acao, alvos: [alvo(linha)] })}
              />
            ))}
          </tbody>
        </table>
        {/* O rodapé vem do servidor (PaginaConteudos) e, numa navegação, o Flight pode entregá-lo adiado: uma
            referência dentro de outra, quando a linha do payload passa do tamanho máximo e o elemento ainda
            espera as linhas de que depende. A conferência de key do React não olha dentro da segunda
            referência e acusa “Each child in a list should have a unique key”. Com a key aqui, o rodapé
            entra na lista já identificado, chegue como chegar. */}
        <React.Fragment key="rodape">{rodape}</React.Fragment>
      </section>

      <ConfirmarAcao
        pedido={pedido}
        aoFechar={() => setPedido(null)}
        aoConcluir={(_acao, feitos) => {
          if (feitos.length > 0) setSelecionados(new Set());
          router.refresh();
        }}
      />
    </>
  );
}

function Linha({
  linha,
  comSelecao,
  marcada,
  aoMarcar,
  aoPedir,
}: {
  linha: LinhaDaTabela;
  comSelecao: boolean;
  marcada: boolean;
  aoMarcar: (sim: boolean) => void;
  aoPedir: (acao: AcaoDoMenu) => void;
}) {
  const tipo = NOME_DO_TIPO[linha.tipo];
  const router = useRouter();
  const abrir =
    linha.hrefEditor && linha.estado !== "arquivado"
      ? { href: linha.hrefEditor, rotulo: linha.somenteVer ? "Abrir" : "Editar", nome: `${linha.somenteVer ? "Abrir" : "Editar"} “${linha.titulo}”` }
      : null;
  const extras: ItemExtraDoMenu[] = [
    ...(linha.hrefRapida
      ? [{ rotulo: "Edição rápida", nome: `Edição rápida de “${linha.titulo}”`, icone: SlidersHorizontal, aoSelecionar: () => router.push(linha.hrefRapida!, { scroll: false }) }]
      : []),
    ...(abrir ? [{ rotulo: abrir.rotulo, nome: abrir.nome, icone: linha.somenteVer ? Eye : Pencil, aoSelecionar: () => router.push(abrir.href) }] : []),
  ];
  return (
    <tr
      data-selecionada={marcada || undefined}
      className={cn(
        // Cartão (abaixo do lg): grade de 3 colunas, [seleção] tipo · estado / título · ações / data. No toque, a
        // célula da seleção tem o tamanho da área de toque e as linhas se afastam, para o título não cobrir a caixa (E48).
        "relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-2 max-lg:pointer-coarse:gap-y-3 rounded-[16px] border border-borda-padrao bg-fundo-superficie px-4 py-3.5",
        "data-[selecionada]:bg-destaque-azul-suave/60",
        "lg:table-row lg:rounded-none lg:border-x-0 lg:border-b-0 lg:bg-transparent lg:px-0 lg:py-0 lg:first:border-t-0",
      )}
    >
      {comSelecao ? (
        <td className="col-start-1 row-start-1 flex items-center justify-center max-lg:pointer-coarse:size-11 lg:table-cell lg:w-12 lg:py-4 lg:pl-5">
          <Checkbox aria-label={`Selecionar “${linha.titulo}”`} checked={marcada} onCheckedChange={(sim) => aoMarcar(sim === true)} />
        </td>
      ) : null}
      <td className={cn("col-span-2 col-start-1 row-start-2 lg:py-4 lg:pr-3", comSelecao ? "lg:pl-2" : "lg:pl-5")}>
        {/* Logo acima do corte, com as pílulas do estado numa linha, o título ainda mostra algumas palavras:
            largura mínima, com o espaço tirado do espaçamento das outras colunas até o 2xl (#51). */}
        <div className="flex min-w-0 flex-col gap-1 lg:min-w-[10rem]">
          {linha.hrefEditor ? (
            <Link
              href={linha.hrefEditor}
              className={cn(
                // No toque, área mínima (--alvo-toque) pelo padding, com margem negativa para manter o desenho; o link
                // fica por cima da linha do autor. O corte (line-clamp) fica no texto de dentro: no
                // próprio link, o padding deixaria a linha escondida vazar sobre o autor (E48).
                "relative z-[1] block texto-titulo-card-pequeno pointer-coarse:-my-[calc((var(--alvo-toque)_-_1lh)/2)] pointer-coarse:py-[calc((var(--alvo-toque)_-_1lh)/2)] outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring",
                linha.semTitulo ? "text-texto-terciario italic" : "text-texto-primario",
              )}
            >
              {/* Texto de quem escreve: quebra em qualquer ponto (uma palavra longa não alarga a coluna) e, cortado, o
                  título inteiro fica no title (#16). */}
              <span title={linha.titulo} className="line-clamp-2 [overflow-wrap:anywhere] lg:line-clamp-1">
                {linha.titulo}
              </span>
            </Link>
          ) : (
            <span className="texto-titulo-card-pequeno text-texto-primario [overflow-wrap:anywhere]">{linha.titulo}</span>
          )}
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 texto-pequeno text-texto-secundario [overflow-wrap:anywhere]">
            {linha.categoria ? <SeloCategoria nome={linha.categoria.nome} cor={linha.categoria.cor} className="max-w-full" /> : null}
            <span className="min-w-0">{linha.autorNome}</span>
          </span>
        </div>
      </td>
      <td className={cn("row-start-1 texto-pequeno text-texto-secundario lg:px-2 lg:py-4 2xl:px-3", comSelecao ? "col-start-2" : "col-span-2 col-start-1")}>
        <span className="inline-flex items-center gap-1.5">
          <tipo.icone aria-hidden className="size-4" />
          {tipo.rotulo}
        </span>
      </td>
      <td className="col-start-3 row-start-1 justify-self-end lg:px-2 lg:py-4 2xl:px-3">
        {/* Na tabela, do lg até antes do 2xl, estado e vigência ficam um embaixo do outro (“Publicado” e, embaixo,
            “Vigente”): numa linha só, o acordo vigente deixava a tabela mais larga que a caixa. Do 2xl em diante, numa
            linha (#51, #16). */}
        <span className="inline-flex flex-wrap items-center justify-end gap-1.5 lg:flex-col lg:flex-nowrap lg:items-start lg:justify-start lg:gap-1 2xl:flex-row 2xl:items-center 2xl:gap-1.5 2xl:whitespace-nowrap">
          <SeloEstado estado={linha.estado} />
          <SeloVigencia selo={linha.seloVigencia ?? null} />
        </span>
      </td>
      <td className="hidden texto-pequeno whitespace-nowrap text-texto-secundario lg:px-2 lg:py-4 xl:table-cell 2xl:px-3">{linha.noSite}</td>
      <td className="col-span-3 col-start-1 row-start-3 texto-pequeno text-texto-secundario lg:px-2 lg:py-4 2xl:px-3">
        <span className="lg:hidden">{linha.resumo}</span>
        <span className="hidden whitespace-nowrap lg:inline">{linha.atualizado}</span>
      </td>
      <td className="col-start-3 row-start-2 self-start max-lg:pointer-coarse:py-1 lg:px-3 lg:py-4 2xl:px-5">
        {/* No toque, vão para a área de toque de um ícone não cobrir a do vizinho (E48); no cartão, o py
            guarda a área de toque, que passa 4 px dos ícones. Do lg ao 2xl, só o ⋯ (#51): Edição rápida e
            Editar viram os primeiros itens dele, para o título ter espaço (ele também abre o editor). */}
        <div className="flex items-center gap-1 pointer-coarse:vao-toque-9">
          {linha.hrefRapida ? (
            <Link
              href={linha.hrefRapida}
              scroll={false}
              aria-label={`Edição rápida de “${linha.titulo}”`}
              title="Edição rápida"
              className={cn(BOTAO_ICONE, SO_FORA_DO_MEIO)}
            >
              <SlidersHorizontal aria-hidden className="size-[18px]" />
            </Link>
          ) : null}
          {abrir ? (
            <Link href={abrir.href} aria-label={abrir.nome} className={cn(BOTAO_ICONE, SO_FORA_DO_MEIO)}>
              {linha.somenteVer ? <Eye aria-hidden className="size-[18px]" /> : <Pencil aria-hidden className="size-[18px]" />}
            </Link>
          ) : null}
          {linha.acoes.length > 0 || extras.length > 0 ? (
            <MenuDeAcoes acoes={linha.acoes} aoPedir={aoPedir} extras={extras} classeDosExtras={SO_NO_MEIO}>
              <button
                type="button"
                aria-label={`Mais ações para “${linha.titulo}”`}
                className={cn(BOTAO_ICONE, linha.acoes.length === 0 && SO_NO_MEIO)}
              >
                <MoreHorizontal aria-hidden className="size-[18px]" />
              </button>
            </MenuDeAcoes>
          ) : null}
        </div>
      </td>
    </tr>
  );
}
