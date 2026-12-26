"use client";

import { ChevronRight, Download, History, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { CLASSE_DO_CAMPO_DE_DATA } from "@/components/painel/escolha-do-dia";
import { AbasDoPeriodo, EscolhaDoPeriodo } from "@/components/painel/escolha-do-periodo";
import { ICONES } from "@/components/painel/navegacao-lateral";
import { IconeFigma } from "@/components/icone-figma";
import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Button } from "@/components/ui/button";
import { useSeletorNoEndereco } from "@/components/use-seletor";
import type { FiltrosDaAtividade, OpcoesDosFiltros, RegistroDaAtividade } from "@/lib/atividade/consulta";
import { baixarDaResposta } from "@/lib/arquivos/baixar";
import { dadosDaArea } from "@/lib/atividade/areas";
import { CAMINHO_DA_ATIVIDADE, enderecoDaAtividade, lerFiltros } from "@/lib/atividade/endereco";
import { fraseDoRegistro, linhaDoRegistro, nomeDaAcao } from "@/lib/atividade/textos";
import { bahiaEmCampos, NOMES_DOS_MESES, somarDias } from "@/lib/datas";
import type { Periodo } from "@/lib/periodo";
import { cn } from "@/lib/utils";

import { acaoVerMais } from "./acoes";
import { DetalheRegistro } from "./detalhe-registro";

const CLASSE_DO_SELETOR = cn(CLASSE_DO_CAMPO_DE_DATA, "w-full");

type Pagina = { registros: RegistroDaAtividade[]; depois: string | null };

/**
 * A tela Atividade (E73; Figma 116:3074). Filtros em seletores (Área, Ação, Pessoa e, a quem vê atendimento,
 * Serviço), o período dos Relatórios e a lista por dia, do mais novo ao mais antigo, 50 por vez. Cada registro
 * abre o detalhe (painel à direita; folha de baixo no celular, E50). Nada se edita nem se apaga (RN18).
 */
export function AreaAtividade({
  filtros,
  hoje,
  opcoes,
  inicial,
  podeExportar,
}: {
  filtros: FiltrosDaAtividade;
  hoje: string;
  opcoes: OpcoesDosFiltros;
  inicial: Pagina;
  podeExportar: boolean;
}) {
  const endereco = (mudanca: Partial<FiltrosDaAtividade>) => enderecoDaAtividade({ ...filtros, ...mudanca }, hoje);

  return (
    <div className="flex flex-1 flex-col gap-5 px-4 pt-5 pb-12 lg:gap-6 lg:px-10 lg:pt-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="texto-titulo-card-grande text-texto-primario">Atividade</h1>
          <p className="max-w-[720px] texto-corpo text-texto-secundario">
            Registro automático de tudo o que é feito no painel. Os registros não podem ser editados nem apagados.
          </p>
        </div>
        {podeExportar ? <ExportarPlanilha periodo={filtros.periodo} /> : null}
      </header>

      <Filtros filtros={filtros} hoje={hoje} opcoes={opcoes} endereco={endereco} />

      {/* Filtros novos, ou registro novo no topo (depois de exportar): a lista volta ao começo, sem o “Ver mais” acumulado. */}
      <Lista key={`${endereco({})}#${inicial.registros[0]?.id ?? ""}`} inicial={inicial} periodo={filtros.periodo} hoje={hoje} limpar={endereco({ area: undefined, acao: undefined, pessoa: undefined, servico: undefined, atendida: undefined })} filtrado={temFiltro(filtros)} podeVerPessoa={opcoes.servicos !== null} endereco={endereco} />
    </div>
  );
}

const FALHA_AO_GERAR = "Não foi possível gerar a planilha. Tente de novo em instantes.";

/** Exportar (só o Administrador geral, E73): a planilha com os filtros da tela. A exportação entra na própria Atividade. */
function ExportarPlanilha({ periodo }: { periodo: Periodo }) {
  const router = useRouter();
  const busca = useSearchParams();
  const [gerando, setGerando] = React.useState(false);

  async function gerar() {
    setGerando(true);
    try {
      const resposta = await fetch(`${CAMINHO_DA_ATIVIDADE}/exportar`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ busca: Object.fromEntries(busca.entries()), periodo }),
      });
      if (!resposta.ok) {
        // Os erros previstos (401, 403, 400) trazem um texto próprio; um erro do servidor pode trazer HTML.
        const mensagem = resposta.status >= 500 ? FALHA_AO_GERAR : (await resposta.text()) || FALHA_AO_GERAR;
        toast.error(mensagem, { duration: Infinity, closeButton: true });
        return;
      }
      const nome = await baixarDaResposta(resposta, "atividade.xlsx");
      toast.success("Planilha gerada", { description: `${nome}. A exportação ficou registrada aqui na Atividade.` });
      router.refresh();
    } catch {
      toast.error("Não foi possível gerar a planilha. Confira a internet e tente de novo.", { duration: Infinity, closeButton: true });
    } finally {
      setGerando(false);
    }
  }

  return (
    <Button carregando={gerando} type="button" variant="secundario" onClick={gerar} disabled={gerando} className="shrink-0 self-start">
      <Download aria-hidden />
      {gerando ? "Gerando…" : "Exportar planilha"}
    </Button>
  );
}

const temFiltro = (filtros: FiltrosDaAtividade) => Boolean(filtros.area || filtros.acao || filtros.pessoa || filtros.servico || filtros.atendida);

function Filtros({
  filtros,
  hoje,
  opcoes,
  endereco,
}: {
  filtros: FiltrosDaAtividade;
  hoje: string;
  opcoes: OpcoesDosFiltros;
  endereco: (mudanca: Partial<FiltrosDaAtividade>) => string;
}) {
  const router = useRouter();
  const com = (mudar: (atual: FiltrosDaAtividade) => Partial<FiltrosDaAtividade>, base: URL) => {
    const atual = lerFiltros(Object.fromEntries(base.searchParams), hoje);
    return enderecoDaAtividade({ ...atual, ...mudar(atual) }, hoje);
  };
  const { periodo } = filtros;
  const referencia = periodo.de <= hoje && hoje <= periodo.ate ? hoje : periodo.de;
  const mostraServico = opcoes.servicos !== null && (filtros.area === "agenda" || filtros.area === "servicos" || Boolean(filtros.servico));
  // A ação vinda do endereço aparece mesmo se ainda não houver registro dela na área.
  const acoes = filtros.acao && !opcoes.acoes.includes(filtros.acao) ? [filtros.acao, ...opcoes.acoes] : opcoes.acoes;

  return (
    <section aria-label="Filtros" className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Seletor id="atividade-area" rotulo="Área" valor={filtros.area ?? ""} destino={(v, base) => com(() => ({ area: v || undefined, acao: undefined }), base)}>
          <option value="">Todas as áreas</option>
          {opcoes.areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nome}
            </option>
          ))}
        </Seletor>
        <Seletor id="atividade-acao" rotulo="Ação" valor={filtros.acao ?? ""} destino={(v, base) => com(() => ({ acao: v || undefined }), base)} desligado={!filtros.area} dica={filtros.area ? undefined : "Escolha uma área para filtrar pela ação."}>
          <option value="">Todas as ações</option>
          {acoes.map((a) => (
            <option key={a} value={a}>
              {nomeDaAcao(a)}
            </option>
          ))}
        </Seletor>
        <Seletor id="atividade-pessoa" rotulo="Pessoa" valor={filtros.pessoa ?? ""} destino={(v, base) => com(() => ({ pessoa: v || undefined }), base)}>
          <option value="">Todas as pessoas</option>
          <option value="sistema">Sistema (tarefas automáticas)</option>
          {opcoes.pessoas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </Seletor>
        {mostraServico ? (
          <Seletor id="atividade-servico" rotulo="Serviço" valor={filtros.servico ?? ""} destino={(v, base) => com(() => ({ servico: v || undefined }), base)}>
            <option value="">Todos os serviços</option>
            {opcoes.servicos!.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </Seletor>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
        <AbasDoPeriodo periodo={periodo} referencia={referencia} endereco={(p) => endereco({ periodo: p })} />
        <EscolhaDoPeriodo
          idBase="atividade-periodo"
          periodo={periodo}
          hoje={hoje}
          aoEscolher={(p) => router.push(endereco({ periodo: p }), { scroll: false })}
          enderecoCom={(mudar, base) => com((atual) => ({ periodo: mudar(atual.periodo) }), base)}
        />
      </div>

      {opcoes.atendida ? (
        <p className="flex flex-wrap items-center gap-2 texto-pequeno text-texto-secundario">
          Pessoa atendida:
          <span className="inline-flex items-center gap-1 rounded-full bg-destaque-azul-suave py-0.5 pr-1 pl-3 font-semibold text-destaque-azul">
            {opcoes.atendida.nome}
            <Link
              href={endereco({ atendida: undefined })}
              scroll={false}
              aria-label={`Tirar o filtro da pessoa atendida ${opcoes.atendida.nome}`}
              className="alvo-toque inline-flex size-7 items-center justify-center rounded-full outline-none hover:bg-fundo-superficie focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              <X aria-hidden className="size-4" />
            </Link>
          </span>
        </p>
      ) : null}
    </section>
  );
}

function Seletor({
  id,
  rotulo,
  valor,
  destino,
  desligado,
  dica,
  children,
}: {
  id: string;
  rotulo: string;
  valor: string;
  destino: (valor: string, base: URL) => string;
  desligado?: boolean;
  dica?: string;
  children: React.ReactNode;
}) {
  const { campo } = useSeletorNoEndereco(valor, destino);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="texto-pequeno text-texto-secundario">
        {rotulo}
      </label>
      <select
        id={id}
        {...campo}
        disabled={desligado}
        aria-describedby={dica ? `${id}-dica` : undefined}
        className={cn(CLASSE_DO_SELETOR, "disabled:opacity-60")}
      >
        {children}
      </select>
      {dica ? (
        <span id={`${id}-dica`} className="sr-only">
          {dica}
        </span>
      ) : null}
    </div>
  );
}

/** “Hoje · 6 de dezembro”, “Ontem · 5 de dezembro”, “Quinta-feira · 3 de dezembro” (com o ano, se for outro). */
function tituloDoDia(dia: string, hoje: string, ontem: string) {
  const [ano, mes, d] = dia.split("-").map(Number) as [number, number, number];
  const data = `${d} de ${NOMES_DOS_MESES[mes - 1]!.toLowerCase()}${dia.slice(0, 4) === hoje.slice(0, 4) ? "" : ` de ${ano}`}`;
  if (dia === hoje) return `Hoje · ${data}`;
  if (dia === ontem) return `Ontem · ${data}`;
  const semana = new Date(Date.UTC(ano, mes - 1, d)).toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" });
  return `${semana.charAt(0).toUpperCase()}${semana.slice(1)} · ${data}`;
}

function Lista({
  inicial,
  periodo,
  hoje,
  limpar,
  filtrado,
  podeVerPessoa,
  endereco,
}: {
  inicial: Pagina;
  /** O período que a tela mostra: vai junto com o “Ver mais” (o padrão não está no endereço). */
  periodo: Periodo;
  hoje: string;
  limpar: string;
  filtrado: boolean;
  podeVerPessoa: boolean;
  endereco: (mudanca: Partial<FiltrosDaAtividade>) => string;
}) {
  const busca = useSearchParams();
  const [pagina, setPagina] = React.useState(inicial);
  const [carregando, setCarregando] = React.useState(false);
  const [aviso, setAviso] = React.useState("");
  const [aberto, setAberto] = React.useState<string | null>(null);
  const origem = React.useRef<HTMLElement | null>(null);

  const verMais = async () => {
    if (!pagina.depois) return;
    setCarregando(true);
    const resposta = await acaoVerMais(Object.fromEntries(busca.entries()), periodo, pagina.depois).catch(() => SEM_CONEXAO);
    setCarregando(false);
    if (resposta.tipo === "erro") {
      setAviso(resposta.mensagem);
      return;
    }
    setPagina({ registros: [...pagina.registros, ...resposta.registros], depois: resposta.depois });
    setAviso(`Mais ${resposta.registros.length} registros carregados.`);
  };

  if (pagina.registros.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-[20px] border border-dashed border-borda-padrao px-6 py-12 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-status-neutro-fundo text-texto-secundario">
          <History aria-hidden className="size-6" />
        </span>
        <p className="max-w-[480px] texto-corpo text-texto-secundario">
          {filtrado ? "Nenhum registro com estes filtros no período." : "Nenhum registro neste período."}
        </p>
        <Button asChild variant="secundario">
          <Link href={filtrado ? limpar : endereco({ periodo: { tipo: "ano", de: `${hoje.slice(0, 4)}-01-01`, ate: `${hoje.slice(0, 4)}-12-31` } })} scroll={false}>
            {filtrado ? "Limpar filtros" : "Ver o ano todo"}
          </Link>
        </Button>
      </div>
    );
  }

  const ontem = somarDias(hoje, -1);
  const dias: { dia: string; registros: RegistroDaAtividade[] }[] = [];
  for (const registro of pagina.registros) {
    const dia = bahiaEmCampos(new Date(registro.quando)).data;
    if (dias.at(-1)?.dia === dia) dias.at(-1)!.registros.push(registro);
    else dias.push({ dia, registros: [registro] });
  }

  return (
    <section aria-label="Registros" className="flex flex-col gap-5 rounded-[20px] border border-borda-padrao bg-fundo-superficie p-3 sm:p-5 lg:p-6">
      {dias.map(({ dia, registros }) => (
        <div key={dia} className="flex flex-col gap-1">
          <h2 id={`dia-${dia}`} className="px-2 texto-etiqueta font-semibold text-texto-terciario uppercase">
            {tituloDoDia(dia, hoje, ontem)}
          </h2>
          <ol aria-labelledby={`dia-${dia}`} className="flex flex-col">
            {registros.map((registro) => (
              <li key={registro.id}>
                <ItemDoRegistro
                  registro={registro}
                  selecionado={aberto === registro.id}
                  aoAbrir={(botao) => {
                    origem.current = botao;
                    setAberto(registro.id);
                  }}
                />
              </li>
            ))}
          </ol>
        </div>
      ))}

      <div className="flex flex-col items-center gap-2 border-t border-borda-padrao pt-4">
        <p className="texto-pequeno text-texto-terciario" aria-live="polite">
          {aviso || "Mais recentes primeiro."}
        </p>
        {pagina.depois ? (
          <Button carregando={carregando} variant="secundario" onClick={verMais} disabled={carregando} className="min-h-11">
            {carregando ? "Carregando…" : "Ver mais"}
          </Button>
        ) : null}
      </div>

      {aberto ? <DetalheRegistro key={aberto} id={aberto} origem={origem} podeVerPessoa={podeVerPessoa} endereco={endereco} aoFechar={() => setAberto(null)} /> : null}
    </section>
  );
}

function ItemDoRegistro({ registro, selecionado, aoAbrir }: { registro: RegistroDaAtividade; selecionado: boolean; aoAbrir: (botao: HTMLButtonElement) => void }) {
  const icone = ICONES[dadosDaArea(registro.area).icone] ?? ICONES.History!;
  const hora = bahiaEmCampos(new Date(registro.quando)).hora;
  return (
    <button
      type="button"
      onClick={(e) => aoAbrir(e.currentTarget)}
      aria-haspopup="dialog"
      className={cn(
        "flex w-full items-start gap-3 rounded-[14px] px-2 py-3 text-left outline-none hover:bg-fundo-superficie-alt focus-visible:ring-[3px] focus-visible:ring-ring sm:gap-4 sm:px-3",
        selecionado && "bg-destaque-azul-suave",
      )}
    >
      <time dateTime={registro.quando} className="w-11 shrink-0 pt-0.5 texto-pequeno text-texto-secundario tabular-nums">
        {hora}
      </time>
      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-status-neutro-fundo text-texto-secundario">
        <IconeFigma src={icone} tamanho={18} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="texto-corpo break-words text-texto-primario">
          <strong className="font-semibold">{registro.ator.nome}</strong> {fraseDoRegistro(registro)}
        </span>
        <span className="texto-pequeno break-words text-texto-secundario">{linhaDoRegistro(registro)}</span>
        {registro.motivo ? <span className="texto-pequeno break-words text-texto-secundario">Motivo: “{registro.motivo}”</span> : null}
      </span>
      <ChevronRight aria-hidden className="mt-0.5 size-5 shrink-0 text-texto-terciario" />
    </button>
  );
}
