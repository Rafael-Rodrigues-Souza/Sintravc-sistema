"use client";

import { Ban, ChevronLeft, ChevronRight, Lock, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { IconeDoServico } from "@/components/icone-do-servico";
import { EscolhaDoDia } from "@/components/painel/escolha-do-dia";
import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Button } from "@/components/ui/button";
import { useSeletor } from "@/components/use-seletor";
import { FILTRO_TODOS, filtroDoValor, valorDoFiltro, type FiltroAgenda } from "@/lib/agenda/filtro";
import type { DiaDaAgenda, ItemDaAgenda, ServicoDaAgenda } from "@/lib/agenda/leitura";
import { diaCurto, diaPorExtenso, horaDaGrade, horaFalada, NOME_DA_ORIGEM } from "@/lib/agenda/regras";
import { somarDias } from "@/lib/datas";
import type { PessoaDaBusca } from "@/lib/pessoas-atendidas/pessoas";
import { duracaoEmTexto } from "@/lib/servicos/regras";
import { cn } from "@/lib/utils";

import { acaoSalvarFiltro } from "./acoes";
import { NOME_DO_ESTADO, SeloDoEstado } from "./selo-do-estado";
import { DetalheAgendamento } from "./detalhe-agendamento";
import { NovoAgendamento } from "./novo-agendamento";
import { FaixaDePendentes, PainelDePendentes } from "./pendentes-da-agenda";
import { Vazio } from "./vazio";

export type PedidoDeNovo = {
  servicoId: string | null;
  inicio: string | null;
  dia: string | null;
  pessoa: { pessoa: PessoaDaBusca; escolhida: string } | null;
};

/** As setas de dia ou semana: pequenas ao lado do campo, sem borda, mas com 44 px de toque. */
const CLASSE_DA_SETA =
  "alvo-toque flex size-11 shrink-0 items-center justify-center rounded-full text-texto-secundario outline-none hover:bg-fundo-superficie-alt hover:text-texto-primario focus-visible:ring-[3px] focus-visible:ring-ring";

const CLASSE_DO_SELETOR =
  "alvo-toque h-11 w-full min-w-0 rounded-full border border-borda-padrao bg-fundo-superficie px-4 texto-pequeno text-texto-primario outline-none focus-visible:ring-[3px] focus-visible:ring-ring sm:w-64";

/**
 * Agenda do dia e da semana (E67, RF56). No computador, uma coluna por serviço, como no Figma (190:25249);
 * abaixo de lg e na semana, uma lista só, por horário, com o nome do serviço (M 191:26309). Nos serviços em
 * que a pessoa marca, o cartão abre o detalhe (E68, `?agendamento=`) e o “Livre” abre o Novo agendamento;
 * nos outros, tudo é só consulta (RN56, correção E10). A faixa de presença pendente fica no topo (244:37671).
 */
export function AreaAgenda({
  hoje,
  dia,
  semana,
  ultimoDia,
  filtro,
  ehAtendimento,
  servicos,
  visiveis,
  dias,
  podeCadastrarPessoa,
  podeExcecaoSuspensao,
  podeCriarServico,
  novo,
  agendamentoInicial,
  pendentes,
  verPendentes,
}: {
  hoje: string;
  dia: string;
  semana: boolean;
  ultimoDia: string;
  filtro: FiltroAgenda;
  ehAtendimento: boolean;
  servicos: ServicoDaAgenda[];
  visiveis: string[];
  dias: DiaDaAgenda[];
  podeCadastrarPessoa: boolean;
  podeExcecaoSuspensao: boolean;
  /** Só o Administrador geral cria serviço: o vazio leva a Serviços só para quem pode. */
  podeCriarServico: boolean;
  novo: PedidoDeNovo | null;
  /** O atendimento aberto pelo endereço (`?agendamento=`). */
  agendamentoInicial: string | null;
  /** Quantos atendimentos com presença pendente a pessoa resolve. */
  pendentes: number;
  verPendentes: boolean;
}) {
  const router = useRouter();
  const [filtroAtual, setFiltroAtual] = React.useState(filtro);
  const porId = React.useMemo(() => new Map(servicos.map((s) => [s.id, s])), [servicos]);
  const servicosVisiveis = servicos.filter((s) => visiveis.includes(s.id));
  const [abertoId, setAbertoId] = React.useState(agendamentoInicial);
  const [listaPendentes, setListaPendentes] = React.useState(verPendentes);
  // Outro dia ou outra semana: o que estava aberto fecha, mas o topo não remonta, para o campo de data não
  // perder o foco enquanto a pessoa digita (E70). O resto da tela remonta pelo `key` do período, lá embaixo.
  const periodo = `${dia}-${semana}`;
  const [periodoAnterior, setPeriodoAnterior] = React.useState(periodo);
  if (periodo !== periodoAnterior) {
    setPeriodoAnterior(periodo);
    setFiltroAtual(filtro);
    setAbertoId(agendamentoInicial);
    setListaPendentes(verPendentes);
  }
  const origemDoDetalhe = React.useRef<HTMLElement | null>(null);

  // O detalhe muda só o endereço (sem recarregar a página): dá para copiar o link ou voltar a ele.
  const trocarNoEndereco = (chave: string, valor: string | null) => {
    const url = new URL(window.location.href);
    if (valor) url.searchParams.set(chave, valor);
    else url.searchParams.delete(chave);
    window.history.replaceState(null, "", url);
  };
  const abrirDetalhe = (id: string, origem?: HTMLElement | null) => {
    if (origem) origemDoDetalhe.current = origem;
    setListaPendentes(false);
    trocarNoEndereco("pendentes", null);
    setAbertoId(id);
    trocarNoEndereco("agendamento", id);
  };
  const marcaveis = servicos.filter((s) => s.podeMarcar && !s.indisponivel);

  const endereco = (mudanca: { dia?: string; semana?: boolean; novo?: Partial<Record<"servico" | "inicio" | "dia" | "pessoa", string>> | null }) => {
    const consulta = new URLSearchParams();
    const proximoDia = mudanca.dia ?? dia;
    if (proximoDia !== hoje) consulta.set("dia", proximoDia);
    if (mudanca.semana ?? semana) consulta.set("ver", "semana");
    if (mudanca.novo) {
      consulta.set("novo", "1");
      for (const [chave, valor] of Object.entries(mudanca.novo)) if (valor) consulta.set(chave, valor);
    }
    const texto = consulta.toString();
    return texto ? `/painel/agenda?${texto}` : "/painel/agenda";
  };

  // O seletor continua ligado enquanto grava, para o foco e as teclas não se perderem (E97): se a pessoa troca de
  // novo, a gravação mais nova é a que vale, e a falha volta para o último filtro gravado.
  const filtroGravado = React.useRef(filtro);
  const gravacao = React.useRef(0);
  const mudarFiltro = async (novoFiltro: FiltroAgenda) => {
    const esta = ++gravacao.current;
    setFiltroAtual(novoFiltro);
    const r = await acaoSalvarFiltro(novoFiltro).catch(() => SEM_CONEXAO);
    if (r.tipo !== "erro") filtroGravado.current = novoFiltro;
    if (esta !== gravacao.current) return;
    if (r.tipo === "erro") {
      setFiltroAtual(filtroGravado.current);
      toast.error(r.mensagem, { duration: Infinity, closeButton: true });
      return;
    }
    router.refresh();
  };
  const seletorDoFiltro = useSeletor(valorDoFiltro(filtroAtual), (valor) => {
    if (valor !== valorDoFiltro(filtroAtual)) void mudarFiltro(filtroDoValor(valor));
  });

  const passo = semana ? 7 : 1;

  // Uma escolha no campo é uma entrada só no histórico (E70): ao digitar, o Chrome forma datas completas no
  // caminho (o dia novo com o mês antigo…). A primeira vai com `push`; as outras, com o foco ainda no campo e o
  // endereço já trocado, com `replace`. Comparar o endereço, e não contar as escolhas, evita substituir o dia
  // de antes quando o primeiro `push` ainda não chegou.
  const enderecoAoFocar = React.useRef<string | null>(null);
  const escolherDia = (escolhido: string) => {
    const destino = endereco({ dia: escolhido });
    if (enderecoAoFocar.current !== null && window.location.href !== enderecoAoFocar.current) router.replace(destino, { scroll: false });
    else router.push(destino, { scroll: false });
  };
  const itens = dias.flatMap((d) => d.itens);
  const agendados = itens.filter((i) => i.tipo === "agendamento").length;
  const livres = itens.filter((i) => i.tipo === "livre").reduce((soma, i) => soma + (i.tipo === "livre" ? i.vagas : 0), 0);
  const faltas = itens.filter((i) => i.tipo === "agendamento" && i.estado === "faltou").length;

  const titulo = semana ? `Semana de ${diaCurto(dias[0]!.dia)} a ${diaCurto(dias.at(-1)!.dia)}` : diaPorExtenso(dia);
  // No celular, o campo já mostra a data: o título diz o dia da semana ou o intervalo da semana.
  const tituloCurto = semana ? `Semana de ${diaCurto(dias[0]!.dia).slice(5)} a ${diaCurto(dias.at(-1)!.dia).slice(5)}` : diaPorExtenso(dia);
  const meusNomes = servicos.filter((s) => s.meu).map((s) => s.nome);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <div className="flex items-center gap-1">
            <Link
              href={endereco({ dia: somarDias(dia, -passo) })}
              aria-label={semana ? "Semana anterior" : "Dia anterior"}
              className={CLASSE_DA_SETA}
            >
              <ChevronLeft aria-hidden className="size-5" />
            </Link>
            <div className="min-w-0 flex-1 sm:flex-none">
              <EscolhaDoDia
                id="agenda-dia-mostrado"
                rotulo={semana ? "Dia da semana mostrada" : "Dia da agenda"}
                valor={dia}
                aoFocar={() => {
                  enderecoAoFocar.current = window.location.href;
                }}
                aoEscolher={escolherDia}
              />
            </div>
            <Link
              href={endereco({ dia: somarDias(dia, passo) })}
              aria-label={semana ? "Próxima semana" : "Próximo dia"}
              className={CLASSE_DA_SETA}
            >
              <ChevronRight aria-hidden className="size-5" />
            </Link>
            {dia !== hoje ? (
              <Button asChild variant="secundario" size="pequeno" className="ml-1 shrink-0">
                <Link href={endereco({ dia: hoje })}>Hoje</Link>
              </Button>
            ) : null}
          </div>
          <h2 className="min-w-0 texto-titulo-card text-texto-primario" aria-live="polite">
            {titulo === tituloCurto ? (
              titulo
            ) : (
              <>
                <span className="hidden sm:inline">{titulo}</span>
                <span className="sm:hidden">{tituloCurto}</span>
              </>
            )}
          </h2>
        </div>
        {marcaveis.length > 0 ? (
          <Button asChild className="shrink-0 rounded-full">
            <Link id="agenda-novo" href={endereco({ novo: { dia: dia >= hoje ? dia : hoje } })} scroll={false}>
              <Plus aria-hidden />
              Novo agendamento
            </Link>
          </Button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <nav aria-label="Período" className="flex shrink-0 rounded-full border border-borda-padrao bg-fundo-superficie p-1">
          {[
            { rotulo: "Dia", ativo: !semana, href: endereco({ semana: false }) },
            { rotulo: "Semana", ativo: semana, href: endereco({ semana: true }) },
          ].map((o) => (
            <Link
              key={o.rotulo}
              href={o.href}
              aria-current={o.ativo ? "page" : undefined}
              className={cn(
                "alvo-toque flex h-9 flex-1 items-center justify-center rounded-full px-5 texto-pequeno font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring sm:flex-none",
                o.ativo ? "bg-destaque-marinho-fixo text-texto-invertido" : "text-texto-secundario hover:text-texto-primario",
              )}
            >
              {o.rotulo}
            </Link>
          ))}
        </nav>
        <label className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 texto-pequeno text-texto-secundario">Mostrar</span>
          <select
            {...seletorDoFiltro.campo}
            className={CLASSE_DO_SELETOR}
          >
            {ehAtendimento || meusNomes.length > 0 ? <option value="meus">Meus serviços</option> : null}
            <option value="todos">Todos os serviços</option>
            {servicos.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </select>
        </label>
        <p className="texto-pequeno text-texto-terciario">O filtro fica salvo para você.</p>
        <ul aria-label="Resumo do período" className="flex flex-wrap gap-2 sm:ml-auto">
          <li>
            <Contador tom="azul">{agendados === 1 ? "1 agendado" : `${agendados} agendados`}</Contador>
          </li>
          <li>
            <Contador tom="sucesso">{livres === 1 ? "1 livre" : `${livres} livres`}</Contador>
          </li>
          {faltas > 0 ? (
            <li>
              <Contador tom="aviso">{faltas === 1 ? "1 falta" : `${faltas} faltas`}</Contador>
            </li>
          ) : null}
        </ul>
      </div>

      <React.Fragment key={periodo}>
        <FaixaDePendentes
          total={pendentes}
          aoVer={() => {
            setListaPendentes(true);
            trocarNoEndereco("pendentes", "1");
          }}
        />

        {servicos.length === 0 ? (
          podeCriarServico ? (
            <Vazio frase="Nenhum serviço cadastrado ainda. Cadastre os serviços para começar a marcar atendimentos.">
              <Button asChild variant="secundario" size="pequeno">
                <Link href="/painel/servicos">Ir para Serviços</Link>
              </Button>
            </Vazio>
          ) : (
            <Vazio frase="Nenhum serviço cadastrado ainda. Quem cadastra é o Administrador geral, em Serviços." />
          )
        ) : servicosVisiveis.length === 0 ? (
          <Vazio frase="Você ainda não é responsável por nenhum serviço. Veja a agenda de todos, só para consulta.">
            <Button variant="secundario" size="pequeno" onClick={() => void mudarFiltro(FILTRO_TODOS)}>
              Ver todos os serviços
            </Button>
          </Vazio>
        ) : (
          <>
            {filtroAtual.tipo === "meus" ? <p className="texto-pequeno text-texto-secundario">Mostrando os seus serviços: {meusNomes.join(", ")}.</p> : null}
            {semana ? (
              <div className="flex flex-col gap-6">
                {dias.map((d) => (
                  <section key={d.dia} aria-labelledby={`dia-${d.dia}`} className="flex flex-col gap-3">
                    <h3 id={`dia-${d.dia}`} className={cn("texto-titulo-card-pequeno", d.dia === hoje ? "text-destaque-azul" : "text-texto-primario")}>
                      {diaPorExtenso(d.dia)}
                      {d.dia === hoje ? " · hoje" : ""}
                    </h3>
                    <ListaDoDia itens={d.itens} porId={porId} endereco={endereco} dia={d.dia} vazio="Sem atendimento neste dia." aoAbrir={abrirDetalhe} />
                  </section>
                ))}
              </div>
            ) : (
              <>
                <div className="lg:hidden">
                  <ListaDoDia itens={dias[0]!.itens} porId={porId} endereco={endereco} dia={dia} vazio="Sem atendimento neste dia nos serviços escolhidos." aoAbrir={abrirDetalhe} />
                </div>
                <div className="hidden gap-4 lg:grid lg:grid-cols-[repeat(auto-fit,minmax(300px,1fr))]">
                  {servicosVisiveis.map((s) => (
                    <ColunaDoServico key={s.id} servico={s} itens={dias[0]!.itens.filter((i) => i.servicoId === s.id)} endereco={endereco} dia={dia} aoAbrir={abrirDetalhe} />
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {novo ? (
          <NovoAgendamento
            pedido={novo}
            servicos={marcaveis}
            hoje={hoje}
            ultimoDia={ultimoDia}
            podeCadastrarPessoa={podeCadastrarPessoa}
            podeExcecaoSuspensao={podeExcecaoSuspensao}
            aoFechar={() => router.replace(endereco({ novo: null }), { scroll: false })}
            aoMarcar={(quando) => {
              router.replace(endereco({ novo: null, dia: quando }), { scroll: false });
              router.refresh();
            }}
          />
        ) : null}
        {abertoId ? (
          <DetalheAgendamento
            key={abertoId}
            id={abertoId}
            hoje={hoje}
            ultimoDia={ultimoDia}
            origem={origemDoDetalhe}
            aoFechar={() => {
              setAbertoId(null);
              trocarNoEndereco("agendamento", null);
            }}
            aoMudou={() => router.refresh()}
            aoAbrir={(id) => abrirDetalhe(id)}
          />
        ) : null}
        {listaPendentes ? (
          <PainelDePendentes
            aoFechar={() => {
              setListaPendentes(false);
              trocarNoEndereco("pendentes", null);
            }}
            aoAbrir={(id) => abrirDetalhe(id)}
          />
        ) : null}
        {dia > ultimoDia ? (
          <p className="texto-pequeno text-texto-secundario">Este dia ainda não aceita agendamento: dá para marcar até {diaCurto(ultimoDia)}.</p>
        ) : null}
      </React.Fragment>
    </div>
  );
}

type Endereco = (mudanca: { novo?: Partial<Record<"servico" | "inicio" | "dia" | "pessoa", string>> | null }) => string;

function Contador({ children, tom }: { children: React.ReactNode; tom: "azul" | "sucesso" | "aviso" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 texto-pequeno font-semibold whitespace-nowrap",
        tom === "azul" && "bg-destaque-azul-suave text-destaque-azul",
        tom === "sucesso" && "bg-status-sucesso-fundo text-status-sucesso-texto",
        tom === "aviso" && "bg-status-aviso-fundo text-status-aviso-texto",
      )}
    >
      {children}
    </span>
  );
}

/**
 * Um agendamento: hora, pessoa, estado, origem e a exceção. Nos serviços em que a pessoa marca, o cartão é um
 * botão que abre o detalhe (E68); nos outros, só consulta (E10).
 */
function CartaoDoAgendamento({
  item,
  servico,
  mostrarServico = false,
  aoAbrir,
}: {
  item: Extract<ItemDaAgenda, { tipo: "agendamento" }>;
  servico?: ServicoDaAgenda;
  mostrarServico?: boolean;
  aoAbrir: AoAbrir;
}) {
  const classe = cn("flex w-full items-start gap-3 rounded-[14px] border border-borda-padrao p-3 text-left", item.estado === "faltou" ? "bg-status-aviso-fundo" : "bg-fundo-superficie");
  const conteudo = (
    <>
      <span className="w-14 shrink-0 pt-0.5 texto-titulo-card-pequeno text-destaque-azul tabular-nums">{horaDaGrade(item.inicio)}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        {/* O selo desce para baixo do nome quando a coluna é estreita, em vez de espremer o nome. */}
        <span className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
          <span className="min-w-[10rem] flex-1 break-words texto-corpo-destaque text-texto-primario">{item.pessoa}</span>
          <SeloDoEstado estado={item.estado} />
        </span>
        <span className="texto-pequeno text-texto-secundario">
          {[mostrarServico ? servico?.nome : null, item.titular ? `dependente de ${item.titular}` : null, item.origem ? NOME_DA_ORIGEM[item.origem] : null]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {item.excecao ? (
          <span className="w-fit rounded-full bg-destaque-azul-suave px-2.5 py-0.5 texto-pequeno font-semibold text-destaque-azul">Exceção ao limite</span>
        ) : null}
      </span>
    </>
  );
  if (!servico?.podeMarcar) {
    return (
      <li data-testid="agendamento" className={classe}>
        {conteudo}
      </li>
    );
  }
  return (
    <li data-testid="agendamento">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${item.pessoa} · ${servico.nome} · ${horaFalada(item.inicio)} · ${NOME_DO_ESTADO[item.estado]}`}
        onClick={(e) => aoAbrir(item.id, e.currentTarget)}
        className={cn(classe, item.estado === "faltou" ? "hover:border-borda-forte" : "clicavel-cartao", "alvo-toque cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-ring")}
      >
        {conteudo}
      </button>
    </li>
  );
}

/** Os horários do dia cobertos por um bloqueio, com o motivo (RN35, E68). Só informa: a aba Bloqueios remove. */
function CartaoBloqueado({ item, servico }: { item: Extract<ItemDaAgenda, { tipo: "bloqueado" }>; servico?: ServicoDaAgenda }) {
  return (
    <li data-testid="bloqueado" className="flex items-start gap-3 rounded-[14px] border border-borda-padrao bg-fundo-superficie-alt p-3">
      <span className="w-14 shrink-0 pt-0.5 texto-titulo-card-pequeno text-texto-secundario tabular-nums">{horaDaGrade(item.inicio)}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-1.5 texto-corpo-destaque text-texto-primario">
          <Ban aria-hidden className="size-4 shrink-0 text-texto-secundario" />
          Bloqueado até {horaDaGrade(item.fim)}
        </span>
        <span className="break-words texto-pequeno text-texto-secundario">{[servico?.nome, item.motivo].filter(Boolean).join(" · ")}</span>
      </span>
    </li>
  );
}

/** Um horário livre: abre o Novo agendamento naquele horário, se a pessoa marca neste serviço. */
function CartaoLivre({ item, servico, endereco, dia, comServico }: { item: Extract<ItemDaAgenda, { tipo: "livre" }>; servico?: ServicoDaAgenda; endereco: Endereco; dia: string; comServico: boolean }) {
  const vagas = item.vagas > 1 ? ` · ${item.vagas} vagas` : "";
  const conteudo = (
    <>
      <span className="w-14 shrink-0 texto-titulo-card-pequeno text-status-sucesso-texto tabular-nums">{horaDaGrade(item.inicio)}</span>
      <span className="min-w-0 flex-1">
        <span className="block texto-corpo-destaque text-status-sucesso-texto">
          Livre<span className="font-normal">{vagas}</span>
        </span>
        {comServico && servico ? <span className="block texto-pequeno text-texto-secundario">{servico.nome}</span> : null}
      </span>
    </>
  );
  const classe = "flex items-center gap-3 rounded-[14px] border border-dashed border-borda-forte p-3";
  if (!servico?.podeMarcar) {
    return (
      <li data-testid="livre" className={classe}>
        {conteudo}
      </li>
    );
  }
  return (
    <li data-testid="livre">
      <Link
        href={endereco({ novo: { servico: item.servicoId, inicio: item.inicio, dia } })}
        aria-label={`Marcar às ${horaFalada(item.inicio)} em ${servico.nome}${vagas}`}
        scroll={false}
        className={cn(classe, "alvo-toque outline-none hover:border-status-sucesso-texto hover:bg-status-sucesso-fundo focus-visible:ring-[3px] focus-visible:ring-ring")}
      >
        {conteudo}
        <Plus aria-hidden className="size-5 shrink-0 text-status-sucesso-texto" />
      </Link>
    </li>
  );
}

/** A lista de um dia, por horário, com o nome do serviço (celular, tablet em pé e a semana). */
type AoAbrir = (id: string, origem?: HTMLElement | null) => void;

function ListaDoDia({
  itens,
  porId,
  endereco,
  dia,
  vazio,
  aoAbrir,
}: {
  itens: ItemDaAgenda[];
  porId: Map<string, ServicoDaAgenda>;
  endereco: Endereco;
  dia: string;
  vazio: string;
  aoAbrir: AoAbrir;
}) {
  if (itens.length === 0) return <p className="rounded-[14px] bg-fundo-superficie-alt p-4 texto-pequeno text-texto-secundario">{vazio}</p>;
  return (
    <ul aria-label={`Horários de ${diaCurto(dia)}`} className="flex flex-col gap-2">
      {itens.map((item) =>
        item.tipo === "agendamento" ? (
          <CartaoDoAgendamento key={item.id} item={item} servico={porId.get(item.servicoId)} mostrarServico aoAbrir={aoAbrir} />
        ) : item.tipo === "bloqueado" ? (
          <CartaoBloqueado key={`b-${item.servicoId}-${item.inicio}`} item={item} servico={porId.get(item.servicoId)} />
        ) : (
          <CartaoLivre key={`${item.servicoId}-${item.inicio}`} item={item} servico={porId.get(item.servicoId)} endereco={endereco} dia={dia} comServico />
        ),
      )}
    </ul>
  );
}

/** Uma coluna por serviço no computador (Figma 190:25249). */
function ColunaDoServico({ servico, itens, endereco, dia, aoAbrir }: { servico: ServicoDaAgenda; itens: ItemDaAgenda[]; endereco: Endereco; dia: string; aoAbrir: AoAbrir }) {
  const idTitulo = `coluna-${servico.id}`;
  return (
    <section
      aria-labelledby={idTitulo}
      data-testid="coluna-servico"
      className={cn("flex min-w-0 flex-col gap-3 rounded-[20px] border border-borda-padrao p-4", servico.podeMarcar ? "bg-fundo-superficie" : "bg-fundo-superficie-alt")}
    >
      <header className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-destaque-azul-suave text-destaque-azul">
          <IconeDoServico nome={servico.icone} className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 id={idTitulo} className="min-w-0 break-words texto-titulo-card-pequeno text-texto-primario">
            {servico.nome}
          </h3>
          <p className="texto-pequeno text-texto-secundario">{[servico.horarios.join(" · ") || "Sem dias e horários", duracaoEmTexto(servico.duracaoMin)].join(" · ")}</p>
          <div className="flex flex-wrap gap-2">
            {servico.indisponivel ? <span className="rounded-full bg-status-neutro-fundo px-2.5 py-0.5 texto-pequeno font-semibold text-status-neutro-texto ring-1 ring-borda-padrao ring-inset">Indisponível</span> : null}
            {!servico.podeMarcar ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-status-neutro-fundo px-2.5 py-0.5 texto-pequeno font-semibold text-status-neutro-texto ring-1 ring-borda-padrao ring-inset">
                <Lock aria-hidden className="size-3.5" />
                Somente consulta
              </span>
            ) : null}
          </div>
        </div>
      </header>
      {itens.length === 0 ? (
        <p className="rounded-[14px] bg-fundo-superficie-alt p-4 texto-pequeno text-texto-secundario">Sem atendimento neste dia.</p>
      ) : (
        <ul aria-label={`Horários de ${servico.nome}`} className="flex flex-col gap-2">
          {itens.map((item) =>
            item.tipo === "agendamento" ? (
              <CartaoDoAgendamento key={item.id} item={item} servico={servico} aoAbrir={aoAbrir} />
            ) : item.tipo === "bloqueado" ? (
              <CartaoBloqueado key={`b-${item.inicio}`} item={item} />
            ) : (
              <CartaoLivre key={item.inicio} item={item} servico={servico} endereco={endereco} dia={dia} comServico={false} />
            ),
          )}
        </ul>
      )}
    </section>
  );
}
