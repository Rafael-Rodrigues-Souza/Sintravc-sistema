"use client";

import { Briefcase, Calendar, ChevronRight, FileText, History, IdCard, Image as Imagem, KeyRound, LayoutGrid, Megaphone, SlidersVertical, SquarePlay, Star, Users, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";

import { CLASSE_DO_CAMPO_DE_DATA } from "@/components/painel/escolha-do-dia";
import { EscolhaDoPeriodo } from "@/components/painel/escolha-do-periodo";
import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Button } from "@/components/ui/button";
import { periodoDoTipo } from "@/lib/agenda/relatorio/periodo";
import type { FiltrosDaAtividade, OpcoesDosFiltros, RegistroDaAtividade } from "@/lib/atividade/consulta";
import { enderecoDaAtividade } from "@/lib/atividade/endereco";
import { fraseDoRegistro, linhaDoRegistro, nomeDaAcao } from "@/lib/atividade/textos";
import { bahiaEmCampos, NOMES_DOS_MESES, somarDias } from "@/lib/datas";
import { TIPOS_DE_PERIODO, type TipoDePeriodo } from "@/lib/periodo";
import { cn } from "@/lib/utils";

import { acaoVerMais } from "./acoes";
import { DetalheRegistro } from "./detalhe-registro";

const NOME_DO_TIPO: Record<TipoDePeriodo, string> = { dia: "Dia", mes: "Mês", ano: "Ano", personalizado: "Personalizado" };
const CLASSE_DO_SELETOR = cn(CLASSE_DO_CAMPO_DE_DATA, "w-full");

/** O ícone de cada área, o mesmo do menu. */
const ICONE_DA_AREA: Record<string, LucideIcon> = {
  conteudos: FileText,
  comunicados: Megaphone,
  radio: SquarePlay,
  pagina_inicial: Star,
  beneficios: IdCard,
  midia: Imagem,
  servicos: Briefcase,
  agenda: Calendar,
  equipe: Users,
  acesso: KeyRound,
  configuracoes: SlidersVertical,
  atividade: History,
  visao_geral: LayoutGrid,
};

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
  exportar,
}: {
  filtros: FiltrosDaAtividade;
  hoje: string;
  opcoes: OpcoesDosFiltros;
  inicial: Pagina;
  podeExportar: boolean;
  exportar?: React.ReactNode;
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
        {podeExportar ? exportar : null}
      </header>

      <Filtros filtros={filtros} hoje={hoje} opcoes={opcoes} endereco={endereco} />

      {/* Filtros novos: a lista volta ao começo, sem o “Ver mais” acumulado. */}
      <Lista key={endereco({})} inicial={inicial} hoje={hoje} limpar={endereco({ area: undefined, acao: undefined, pessoa: undefined, servico: undefined, atendida: undefined })} filtrado={temFiltro(filtros)} podeVerPessoa={opcoes.servicos !== null} endereco={endereco} />
    </div>
  );
}

const temFiltro = (f: FiltrosDaAtividade) => Boolean(f.area || f.acao || f.pessoa || f.servico || f.atendida);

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
  const ir = (mudanca: Partial<FiltrosDaAtividade>) => router.push(endereco(mudanca), { scroll: false });
  const { periodo } = filtros;
  const referencia = periodo.de <= hoje && hoje <= periodo.ate ? hoje : periodo.de;
  const mostraServico = opcoes.servicos !== null && (filtros.area === "agenda" || filtros.area === "servicos" || Boolean(filtros.servico));
  // A ação vinda do endereço aparece mesmo se ainda não houver registro dela na área.
  const acoes = filtros.acao && !opcoes.acoes.includes(filtros.acao) ? [filtros.acao, ...opcoes.acoes] : opcoes.acoes;

  return (
    <section aria-label="Filtros" className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Seletor id="atividade-area" rotulo="Área" valor={filtros.area ?? ""} aoMudar={(v) => ir({ area: v || undefined, acao: undefined })}>
          <option value="">Todas as áreas</option>
          {opcoes.areas.map((a) => (
            <option key={a.valor} value={a.valor}>
              {a.nome}
            </option>
          ))}
        </Seletor>
        <Seletor id="atividade-acao" rotulo="Ação" valor={filtros.acao ?? ""} aoMudar={(v) => ir({ acao: v || undefined })} desligado={!filtros.area} dica={filtros.area ? undefined : "Escolha uma área para filtrar pela ação."}>
          <option value="">Todas as ações</option>
          {acoes.map((a) => (
            <option key={a} value={a}>
              {nomeDaAcao(a)}
            </option>
          ))}
        </Seletor>
        <Seletor id="atividade-pessoa" rotulo="Pessoa" valor={filtros.pessoa ?? ""} aoMudar={(v) => ir({ pessoa: v || undefined })}>
          <option value="">Todas as pessoas</option>
          <option value="sistema">Sistema (tarefas automáticas)</option>
          {opcoes.pessoas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </Seletor>
        {mostraServico ? (
          <Seletor id="atividade-servico" rotulo="Serviço" valor={filtros.servico ?? ""} aoMudar={(v) => ir({ servico: v || undefined })}>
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
        <nav aria-label="Tipo de período" className="flex shrink-0 rounded-full border border-borda-padrao bg-fundo-superficie p-1">
          {TIPOS_DE_PERIODO.map((tipo) => (
            <Link
              key={tipo}
              href={endereco({ periodo: periodoDoTipo(tipo, referencia, periodo) })}
              scroll={false}
              aria-current={periodo.tipo === tipo ? "page" : undefined}
              className={cn(
                "alvo-toque flex h-9 flex-1 items-center justify-center rounded-full px-3 texto-pequeno font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring sm:px-5 lg:flex-none",
                periodo.tipo === tipo ? "bg-destaque-marinho-fixo text-texto-invertido" : "text-texto-secundario hover:text-texto-primario",
              )}
            >
              {NOME_DO_TIPO[tipo]}
            </Link>
          ))}
        </nav>
        <EscolhaDoPeriodo idBase="atividade-periodo" periodo={periodo} hoje={hoje} aoEscolher={(p) => ir({ periodo: p })} />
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
  aoMudar,
  desligado,
  dica,
  children,
}: {
  id: string;
  rotulo: string;
  valor: string;
  aoMudar: (valor: string) => void;
  desligado?: boolean;
  dica?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="texto-pequeno text-texto-secundario">
        {rotulo}
      </label>
      <select
        id={id}
        value={valor}
        disabled={desligado}
        aria-describedby={dica ? `${id}-dica` : undefined}
        onChange={(e) => aoMudar(e.target.value)}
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
  hoje,
  limpar,
  filtrado,
  podeVerPessoa,
  endereco,
}: {
  inicial: Pagina;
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
    const r = await acaoVerMais(Object.fromEntries(busca.entries()), pagina.depois).catch(() => SEM_CONEXAO);
    setCarregando(false);
    if (r.tipo === "erro") {
      setAviso(r.mensagem);
      return;
    }
    setPagina({ registros: [...pagina.registros, ...r.registros], depois: r.depois });
    setAviso(`Mais ${r.registros.length} registros carregados.`);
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
  for (const r of pagina.registros) {
    const dia = bahiaEmCampos(new Date(r.quando)).data;
    if (dias.at(-1)?.dia === dia) dias.at(-1)!.registros.push(r);
    else dias.push({ dia, registros: [r] });
  }

  return (
    <section aria-label="Registros" className="flex flex-col gap-5 rounded-[20px] border border-borda-padrao bg-fundo-superficie p-3 sm:p-5 lg:p-6">
      {dias.map(({ dia, registros }) => (
        <div key={dia} className="flex flex-col gap-1">
          <h2 id={`dia-${dia}`} className="px-2 texto-etiqueta font-semibold text-texto-terciario uppercase">
            {tituloDoDia(dia, hoje, ontem)}
          </h2>
          <ol aria-labelledby={`dia-${dia}`} className="flex flex-col">
            {registros.map((r) => (
              <li key={r.id}>
                <ItemDoRegistro
                  registro={r}
                  selecionado={aberto === r.id}
                  aoAbrir={(botao) => {
                    origem.current = botao;
                    setAberto(r.id);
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
          <Button variant="secundario" onClick={verMais} disabled={carregando} className="min-h-11">
            {carregando ? "Carregando…" : "Ver mais"}
          </Button>
        ) : null}
      </div>

      {aberto ? <DetalheRegistro key={aberto} id={aberto} origem={origem} podeVerPessoa={podeVerPessoa} endereco={endereco} aoFechar={() => setAberto(null)} /> : null}
    </section>
  );
}

function ItemDoRegistro({ registro: r, selecionado, aoAbrir }: { registro: RegistroDaAtividade; selecionado: boolean; aoAbrir: (botao: HTMLButtonElement) => void }) {
  const Icone = ICONE_DA_AREA[r.area] ?? History;
  const hora = bahiaEmCampos(new Date(r.quando)).hora;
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
      <time dateTime={r.quando} className="w-11 shrink-0 pt-0.5 texto-pequeno text-texto-secundario tabular-nums">
        {hora}
      </time>
      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-status-neutro-fundo text-texto-secundario">
        <Icone className="size-[18px]" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="texto-corpo break-words text-texto-primario">
          <strong className="font-semibold">{r.ator.nome}</strong> {fraseDoRegistro(r)}
        </span>
        <span className="texto-pequeno break-words text-texto-secundario">{linhaDoRegistro(r)}</span>
        {r.motivo ? <span className="texto-pequeno break-words text-texto-secundario">Motivo: “{r.motivo}”</span> : null}
      </span>
      <ChevronRight aria-hidden className="mt-0.5 size-5 shrink-0 text-texto-terciario" />
    </button>
  );
}
