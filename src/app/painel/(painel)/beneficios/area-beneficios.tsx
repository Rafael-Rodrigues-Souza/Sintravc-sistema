"use client";

import { Archive, ArchiveRestore, ExternalLink, Gift, MoreHorizontal, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import * as React from "react";
import { toast } from "sonner";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogFooter } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ABAS, NOME_DA_ABA, type Aba, type Situacao } from "@/lib/parceiros/regras";
import { cn } from "@/lib/utils";

import { acaoArquivarParceiro, acaoExcluirParceiro, acaoRestaurarParceiro, type Resposta } from "./acoes";
import { FormularioParceiro, type LimitesDoFormulario, type ParceiroNoFormulario } from "./formulario-parceiro";

export type ParceiroNaTela = {
  id: string;
  nome: string;
  descricao: string | null;
  categoriaNome: string | null;
  publicoNome: string;
  descontoPct: number | null;
  descontoNaoDivulgado: boolean;
  logoUrl: string | null;
  /** "31/12/2026", o último dia de validade. */
  validoAte: string | null;
  comecaEm: string | null;
  situacao: Situacao;
  podeExcluir: boolean;
  formulario: ParceiroNoFormulario;
};

/** Selos de estado (Figma 167:17772 e 118:3448, “Ciclo de vida”). */
const SELO: Record<Situacao, { rotulo: string; classe: string; ponto: string }> = {
  rascunho: { rotulo: "Rascunho", classe: "bg-status-neutro-fundo text-status-neutro-texto", ponto: "border border-current" },
  agendado: { rotulo: "Agendado", classe: "bg-destaque-azul-suave text-destaque-azul", ponto: "bg-current" },
  no_site: { rotulo: "Publicado", classe: "bg-status-sucesso-fundo text-status-sucesso-texto", ponto: "bg-current" },
  arquivado: { rotulo: "Arquivado", classe: "bg-status-neutro-fundo text-status-neutro-texto", ponto: "bg-current" },
};

const VAZIO: Record<Aba, string> = {
  todos: "Nenhum parceiro ainda. Cadastre o primeiro para ele aparecer na página Benefícios do site.",
  no_site: "Nenhum parceiro no site agora.",
  agendado: "Nenhum parceiro agendado.",
  rascunho: "Nenhum rascunho.",
  arquivado: "Nenhum parceiro arquivado.",
};

type Confirmacao = { tipo: "arquivar" | "excluir"; item: ParceiroNaTela } | null;

/** Benefícios no painel (RF47, P5; Figma 167:17772). Sem frame mobile: segue o E50 (a tabela vira cartões). */
export function AreaBeneficios({
  aba,
  categoriaId,
  contagem,
  itens,
  categorias,
  vencendo,
  limites,
  novo: abrirNovo,
  abrir,
}: {
  aba: Aba;
  categoriaId: string | null;
  contagem: Record<Aba, number>;
  itens: ParceiroNaTela[];
  categorias: { id: string; nome: string }[];
  vencendo: { id: string; nome: string; quando: string }[];
  limites: LimitesDoFormulario;
  novo?: boolean;
  abrir?: ParceiroNoFormulario;
}) {
  const router = useRouter();
  const caminho = usePathname();
  const parametros = useSearchParams();
  const [formAberto, setFormAberto] = React.useState(false);
  const [emEdicao, setEmEdicao] = React.useState<ParceiroNoFormulario | null>(null);
  const [confirmacao, setConfirmacao] = React.useState<Confirmacao>(null);
  const [ocupado, setOcupado] = React.useState(false);

  const novo = () => {
    setEmEdicao(null);
    setFormAberto(true);
  };
  const editar = (formulario: ParceiroNoFormulario) => {
    setEmEdicao(formulario);
    setFormAberto(true);
  };

  // “Criar conteúdo” (?novo=1) ou o “Usado em” da Mídia (?parceiro=<id>): abre o formulário uma vez.
  const pedido = abrirNovo ? "novo" : (abrir?.id ?? null);
  const [pedidoAtendido, setPedidoAtendido] = React.useState<string | null>(null);
  if (pedido !== pedidoAtendido) {
    setPedidoAtendido(pedido);
    if (pedido === "novo") novo();
    else if (abrir) editar(abrir);
  }

  // E limpa o endereço, para o voltar e o atualizar não abrirem de novo.
  React.useEffect(() => {
    if (!pedido) return;
    const novos = new URLSearchParams(parametros.toString());
    novos.delete("novo");
    novos.delete("parceiro");
    router.replace(`${caminho}${novos.size ? `?${novos}` : ""}`, { scroll: false });
    // Só na chegada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedido]);

  const endereco = (mudanca: { aba?: Aba; categoria?: string | null }) => {
    const consulta = new URLSearchParams();
    const proximaAba = mudanca.aba ?? aba;
    const proximaCategoria = mudanca.categoria === undefined ? categoriaId : mudanca.categoria;
    if (proximaAba !== "todos") consulta.set("aba", proximaAba);
    if (proximaCategoria) consulta.set("categoria", proximaCategoria);
    return `/painel/beneficios${consulta.size ? `?${consulta}` : ""}`;
  };

  const depois = (r: Resposta, sucesso: string) => {
    if (r.tipo === "erro") {
      toast.error(r.mensagem, { duration: Infinity, closeButton: true });
      return false;
    }
    toast.success(sucesso);
    router.refresh();
    return true;
  };

  const restaurar = async (item: ParceiroNaTela) => {
    depois(await acaoRestaurarParceiro({ id: item.id }).catch(() => SEM_CONEXAO), `${item.nome} voltou para os rascunhos`);
  };

  const confirmar = async () => {
    if (!confirmacao) return;
    setOcupado(true);
    const { tipo, item } = confirmacao;
    const r = await (tipo === "arquivar" ? acaoArquivarParceiro({ id: item.id }) : acaoExcluirParceiro({ id: item.id })).catch(() => SEM_CONEXAO);
    setOcupado(false);
    if (depois(r, tipo === "arquivar" ? `${item.nome} saiu do site e foi arquivado` : "Rascunho excluído")) setConfirmacao(null);
  };

  const menu = (item: ParceiroNaTela) => (
    <Menu
      item={item}
      aoEditar={() => editar(item.formulario)}
      aoArquivar={() => setConfirmacao({ tipo: "arquivar", item })}
      aoRestaurar={() => void restaurar(item)}
      aoExcluir={() => setConfirmacao({ tipo: "excluir", item })}
    />
  );

  return (
    <div className="flex flex-1 flex-col gap-5 px-4 pt-5 pb-12 lg:gap-6 lg:px-10 lg:pt-8">
      <header className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="texto-titulo-card-grande text-texto-primario">Benefícios</h1>
          <p className="hidden max-w-[720px] texto-corpo text-texto-secundario lg:block">
            Empresas parceiras que aparecem na página Benefícios do site, com logo e desconto.
          </p>
        </div>
        <Button onClick={novo} aria-label="Novo parceiro" className="shrink-0 rounded-full">
          <Plus aria-hidden />
          <span aria-hidden>
            Novo<span className="hidden lg:inline"> parceiro</span>
          </span>
        </Button>
      </header>

      {vencendo.length > 0 ? (
        <section
          aria-labelledby="vencendo-titulo"
          data-testid="parcerias-vencendo"
          className="flex items-start gap-3 rounded-[16px] bg-status-aviso-fundo p-4 lg:px-6 lg:py-5"
        >
          <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-status-aviso-texto" />
          <div className="flex min-w-0 flex-col gap-1.5">
            <h2 id="vencendo-titulo" className="texto-titulo-card-pequeno text-status-aviso-texto">
              {vencendo.length === 1 ? "1 parceria vence em breve" : `${vencendo.length} parcerias vencem em breve`}
            </h2>
            <ul className="flex flex-col gap-1 texto-pequeno text-texto-primario">
              {vencendo.map((v) => (
                <li key={v.id} className="break-words">
                  <strong className="font-semibold">{v.nome}</strong> {v.quando}. Depois sai do site sozinha.
                </li>
              ))}
            </ul>
            <p className="texto-pequeno text-texto-secundario">Se a parceria continuar, edite e troque o “Válido até”.</p>
          </div>
        </section>
      ) : null}

      <section
        aria-label="Lista de parceiros"
        className="flex min-w-0 flex-col gap-4 lg:overflow-hidden lg:rounded-[20px] lg:border lg:border-borda-padrao lg:bg-fundo-superficie"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:px-6 lg:pt-5">
          <nav aria-label="Situação dos parceiros" className="-mx-4 -my-1 flex items-center gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] lg:mx-0 lg:px-1">
            {ABAS.map((a) => {
              const atual = a === aba;
              return (
                <Link
                  key={a}
                  href={endereco({ aba: a })}
                  aria-current={atual ? "page" : undefined}
                  className={cn(
                    "alvo-toque flex shrink-0 items-center gap-2 rounded-full px-[18px] py-2.5 whitespace-nowrap texto-navegacao outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                    atual
                      ? "bg-destaque-amarelo text-destaque-marinho-fixo"
                      : "border border-borda-padrao bg-fundo-superficie text-texto-secundario hover:bg-fundo-superficie-alt",
                  )}
                >
                  {NOME_DA_ABA[a]}
                  <span className={cn("texto-etiqueta", atual ? "opacity-70" : "text-texto-terciario")}>{contagem[a]}</span>
                </Link>
              );
            })}
          </nav>
          <label className="flex shrink-0 items-center gap-2">
            <span className="sr-only">Categoria</span>
            <select
              value={categoriaId ?? ""}
              onChange={(e) => router.push(endereco({ categoria: e.target.value || null }))}
              className="alvo-toque h-11 w-full rounded-full border border-borda-padrao bg-fundo-superficie px-4 texto-pequeno text-texto-primario outline-none focus-visible:ring-[3px] focus-visible:ring-ring lg:w-56"
            >
              <option value="">Todas as categorias</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </label>
        </div>

        {itens.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-[20px] border border-dashed border-borda-padrao px-6 py-12 text-center lg:mx-6 lg:mb-6">
            <span className="flex size-14 items-center justify-center rounded-full bg-status-neutro-fundo text-texto-secundario">
              <Gift aria-hidden className="size-6" />
            </span>
            <p className="texto-corpo text-texto-secundario">{categoriaId ? "Nenhum parceiro nesta categoria." : VAZIO[aba]}</p>
            {categoriaId ? (
              <Button asChild variant="secundario" size="pequeno">
                <Link href={endereco({ categoria: null })}>Ver todas as categorias</Link>
              </Button>
            ) : (
              <Button variant="secundario" size="pequeno" onClick={novo}>
                <Plus aria-hidden />
                Novo parceiro
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* Computador e tablet deitado: a tabela do Figma (167:17772). */}
            <table className="hidden w-full lg:table">
              <caption className="sr-only">Parceiros</caption>
              <thead className="bg-fundo-superficie-alt">
                <tr className="texto-etiqueta text-texto-terciario uppercase">
                  <th scope="col" className="px-6 py-3 text-left font-semibold">
                    Parceiro
                  </th>
                  <th scope="col" className="w-[120px] px-3 py-3 text-left font-semibold">
                    Desconto
                  </th>
                  <th scope="col" className="w-[150px] px-3 py-3 text-left font-semibold">
                    Válido até
                  </th>
                  <th scope="col" className="w-[150px] px-3 py-3 text-left font-semibold">
                    No site
                  </th>
                  <th scope="col" className="w-[72px] px-6 py-3">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {itens.map((item) => (
                  <tr key={item.id} data-testid="linha-parceiro" className="border-t border-borda-padrao">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-4">
                        <Logo item={item} />
                        <Identificacao item={item} />
                      </div>
                    </td>
                    <td className="px-3 py-4">
                      <Desconto item={item} />
                    </td>
                    <td className="px-3 py-4 texto-pequeno text-texto-primario">
                      <Validade item={item} />
                    </td>
                    <td className="px-3 py-4">
                      <Selo situacao={item.situacao} />
                    </td>
                    <td className="px-6 py-4 text-right">{menu(item)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Celular e tablet em pé: cartões (E50). */}
            <ul className="flex flex-col gap-3 lg:hidden">
              {itens.map((item) => (
                <li key={item.id} data-testid="cartao-parceiro" className="flex flex-col gap-3 rounded-[20px] border border-borda-padrao bg-fundo-superficie p-4">
                  <div className="flex items-start gap-3">
                    <Logo item={item} />
                    <Identificacao item={item} />
                    {menu(item)}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <Selo situacao={item.situacao} />
                    <Desconto item={item} />
                    <span className="texto-pequeno text-texto-secundario">
                      <Validade item={item} rotulo />
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <FormularioParceiro
        aberto={formAberto}
        aoMudar={setFormAberto}
        inicial={emEdicao}
        categorias={categorias}
        limites={limites}
        aoSalvar={() => {
          setFormAberto(false);
          router.refresh();
        }}
      />

      <AlertDialog open={!!confirmacao} onOpenChange={(aberta) => !aberta && !ocupado && setConfirmacao(null)}>
        {confirmacao ? (
          <AlertDialogContent
            icone={confirmacao.tipo === "arquivar" ? "/painel/icone-ocultar.svg" : "/painel/icone-lixeira.svg"}
            tom="perigo"
            titulo={confirmacao.tipo === "arquivar" ? `Arquivar ${confirmacao.item.nome}?` : "Excluir rascunho?"}
            descricao={
              confirmacao.tipo === "arquivar"
                ? "O parceiro sai da página Benefícios agora e vai para Arquivados. Para pôr de volta, restaure como rascunho e publique de novo."
                : `O rascunho de ${confirmacao.item.nome} será apagado de vez. Esta ação não pode ser desfeita.`
            }
          >
            <AlertDialogFooter>
              <AlertDialogCancel asChild>
                <Button variant="secundario" size="pequeno" disabled={ocupado}>
                  {confirmacao.tipo === "arquivar" ? "Manter no site" : "Cancelar"}
                </Button>
              </AlertDialogCancel>
              <Button variant="perigo" size="pequeno" disabled={ocupado} onClick={confirmar}>
                {ocupado ? "Aguarde…" : confirmacao.tipo === "arquivar" ? "Arquivar" : "Excluir rascunho"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        ) : null}
      </AlertDialog>
    </div>
  );
}

/** As iniciais do nome, no lugar do logo que falta (Figma 167:17772). */
function iniciais(nome: string): string {
  const palavras = nome.trim().split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p));
  return ((palavras[0]?.[0] ?? "") + (palavras[1]?.[0] ?? palavras[0]?.[1] ?? "")).toUpperCase();
}

function Logo({ item }: { item: ParceiroNaTela }) {
  return (
    // Com logo, a placa fica branca nos dois temas: logos de terceiros são feitos para fundo claro.
    <span
      className={cn(
        "flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-borda-padrao texto-titulo-card-pequeno text-texto-secundario",
        item.logoUrl ? "bg-white" : "bg-fundo-superficie-alt",
      )}
    >
      {item.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- logo da Mídia (R2/MinIO)
        <img src={item.logoUrl} alt="" loading="lazy" className="size-full object-contain p-1" />
      ) : (
        <span aria-hidden>{iniciais(item.nome)}</span>
      )}
    </span>
  );
}

function Identificacao({ item }: { item: ParceiroNaTela }) {
  const linha = [item.categoriaNome, item.descricao ?? item.publicoNome].filter(Boolean).join(" · ");
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <p className="texto-titulo-card-pequeno break-words text-texto-primario">{item.nome}</p>
      {linha ? <p className="texto-pequeno break-words text-texto-secundario">{linha}</p> : null}
    </div>
  );
}

function Desconto({ item }: { item: Pick<ParceiroNaTela, "descontoPct" | "descontoNaoDivulgado"> }) {
  const pct = item.descontoPct;
  if (item.descontoNaoDivulgado) return <span className="texto-pequeno text-texto-secundario">Não divulgado</span>;
  if (pct === null) return <span className="texto-pequeno text-texto-terciario">Sem desconto</span>;
  return (
    <span className="inline-flex rounded-full bg-status-sucesso-fundo px-2.5 py-1 texto-etiqueta whitespace-nowrap text-status-sucesso-texto uppercase">
      {pct}% off
    </span>
  );
}

function Validade({ item, rotulo }: { item: ParceiroNaTela; rotulo?: boolean }) {
  if (item.situacao === "agendado" && item.comecaEm) return <>Começa em {item.comecaEm}</>;
  const texto = item.validoAte ?? "Sem prazo";
  return <>{rotulo ? `Válido até: ${texto}` : texto}</>;
}

function Selo({ situacao }: { situacao: Situacao }) {
  const { rotulo, classe, ponto } = SELO[situacao];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 texto-etiqueta whitespace-nowrap uppercase", classe)}>
      <span aria-hidden className={cn("size-1.5 rounded-full", ponto)} />
      {rotulo}
    </span>
  );
}

function Menu({
  item,
  aoEditar,
  aoArquivar,
  aoRestaurar,
  aoExcluir,
}: {
  item: ParceiroNaTela;
  aoEditar: () => void;
  aoArquivar: () => void;
  aoRestaurar: () => void;
  aoExcluir: () => void;
}) {
  const classeDoItem =
    "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2.5 texto-pequeno text-texto-primario outline-none data-[highlighted]:bg-fundo-superficie-alt";
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={`Ações de ${item.nome}`}
          className="alvo-toque inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] border border-borda-padrao text-texto-secundario outline-none hover:bg-fundo-superficie-alt focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 flex min-w-[240px] flex-col gap-0.5 rounded-[14px] border border-borda-padrao bg-fundo-superficie p-1.5 shadow-[0_12px_32px_rgb(11_20_36/0.16)]"
        >
          {item.situacao !== "arquivado" ? (
            <DropdownMenu.Item onSelect={aoEditar} className={classeDoItem}>
              <Pencil aria-hidden className="size-4" />
              Editar
            </DropdownMenu.Item>
          ) : (
            <DropdownMenu.Item onSelect={aoRestaurar} className={classeDoItem}>
              <ArchiveRestore aria-hidden className="size-4" />
              Restaurar como rascunho
            </DropdownMenu.Item>
          )}
          {item.situacao === "no_site" ? (
            <DropdownMenu.Item asChild className={classeDoItem}>
              <a href={`/sindicato/beneficios#parceiro-${item.id}`} target="_blank" rel="noopener">
                <ExternalLink aria-hidden className="size-4" />
                Ver no site
                <span className="sr-only">(abre em nova aba)</span>
              </a>
            </DropdownMenu.Item>
          ) : null}
          {item.situacao === "no_site" || item.situacao === "agendado" ? (
            <>
              <DropdownMenu.Separator className="mx-2 my-1 h-px bg-borda-padrao" />
              <DropdownMenu.Item onSelect={aoArquivar} className={cn(classeDoItem, "text-destaque-vermelho")}>
                <Archive aria-hidden className="size-4" />
                Arquivar
              </DropdownMenu.Item>
            </>
          ) : null}
          {item.podeExcluir ? (
            <>
              <DropdownMenu.Separator className="mx-2 my-1 h-px bg-borda-padrao" />
              <DropdownMenu.Item onSelect={aoExcluir} className={cn(classeDoItem, "text-destaque-vermelho")}>
                <Trash2 aria-hidden className="size-4" />
                Excluir
              </DropdownMenu.Item>
            </>
          ) : null}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
