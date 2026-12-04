import { and, asc, desc, eq, gte, inArray, lt, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";

import { banco, type Transacao } from "@/lib/db";
import { agendamento, pessoaAtendida, pessoaEquipe, servico, servicoResponsavel } from "@/lib/db/schema";
import { FUSO } from "@/lib/datas";
import { exigir, pode, SemPermissao, type QuemDaEquipe } from "@/lib/permissoes";
import type { IconeDeServico } from "@/lib/servicos/regras";

import { responsaveisPorServico } from "../atendimento";
import { hojeNaBahia } from "../regras";
import {
  agrupamentoDoGrafico,
  chavesDoGrafico,
  comparacaoDoPeriodo,
  incluiHoje,
  intervaloUtc,
  rotuloDoEixo,
  rotuloDoPeriodo,
  type Periodo,
} from "./periodo";
import { ESCOLHA_MEUS, ESCOLHA_TODOS, POR_PAGINA, type EscolhaDeServico, type ListaDoRelatorio, type NumerosDoServico } from "./tipos";

export { POR_PAGINA } from "./tipos";

/**
 * Os números dos Relatórios de atendimento (RF65, RN38, E69).
 * - Realizado = presença registrada como Concluído. Confirmado e Pendente de registro ficam fora.
 * - Tudo conta pelo dia do atendimento (`inicio`, no calendário da Bahia), não pela data do registro nem do
 *   cancelamento. O remarcado conta uma vez, no horário final (a remarcação muda o `inicio` da mesma linha).
 * - ADM geral e ADM Atendimento veem todos os serviços; o Atendimento, só os seus (RN56): a matriz `relatorio`
 *   confere a lista de serviços do relatório no servidor.
 */

type Leitor = ReturnType<typeof banco> | Transacao;

const ESTADO_DA_LISTA = { realizados: "concluido", faltas: "faltou", cancelados: "cancelado" } as const;

export class ServicoNaoEncontrado extends Error {
  constructor() {
    super("Serviço não encontrado.");
    this.name = "ServicoNaoEncontrado";
  }
}

export type ServicoDoRelatorio = { id: string; nome: string; icone: IconeDeServico; indisponivel: boolean; responsaveisIds: string[] };

/** A escolha padrão do seletor: o Atendimento abre nos seus serviços; os ADMs, em todos. */
export const escolhaPadrao = (quem: QuemDaEquipe): EscolhaDeServico => (quem.perfil === "ATD" ? ESCOLHA_MEUS : ESCOLHA_TODOS);

/**
 * Os serviços que entram no relatório e as opções do seletor. Lança SemPermissao quando a escolha inclui
 * serviço de outro responsável (o ATD com “todos” ou com o id de um serviço que não é dele) e
 * ServicoNaoEncontrado quando o id não existe. O ATD sem nenhum serviço recebe a lista vazia, sem números.
 */
export async function servicosDoRelatorio(db: Leitor, quem: QuemDaEquipe, escolha: EscolhaDeServico = escolhaPadrao(quem)) {
  exigir(quem, "abrir", { tipo: "relatorio" });
  const [linhas, responsaveis] = await Promise.all([
    db
      .select({ id: servico.id, nome: servico.nome, icone: servico.icone, indisponivel: servico.indisponivel })
      .from(servico)
      .orderBy(asc(servico.nome), asc(servico.id)),
    db.select({ servicoId: servicoResponsavel.servicoId, pessoaId: servicoResponsavel.pessoaId }).from(servicoResponsavel),
  ]);
  const responsaveisDo = responsaveisPorServico(responsaveis);
  const todos: ServicoDoRelatorio[] = linhas.map((l) => ({ ...l, icone: l.icone as IconeDeServico, responsaveisIds: responsaveisDo(l.id) }));
  const opcoes = todos.filter((s) => pode(quem, "ver", { tipo: "relatorio", servicos: [s] }));

  let escolhidos: ServicoDoRelatorio[];
  if (escolha === ESCOLHA_TODOS) escolhidos = todos;
  else if (escolha === ESCOLHA_MEUS) escolhidos = todos.filter((s) => s.responsaveisIds.includes(quem.id));
  else {
    const achado = z.uuid().safeParse(escolha).success ? todos.find((s) => s.id === escolha) : undefined;
    if (!achado) throw new ServicoNaoEncontrado();
    escolhidos = [achado];
  }
  // O ATD sem serviço nenhum vê a tela vazia; qualquer outra escolha passa pela matriz.
  if (!(escolha === ESCOLHA_MEUS && escolhidos.length === 0)) exigir(quem, "ver", { tipo: "relatorio", servicos: escolhidos });
  return { escolha, opcoes, escolhidos };
}

const ZERO: NumerosDoServico = { realizados: 0, faltas: 0, canceladosEquipe: 0, canceladosBloqueio: 0, cancelados: 0, pessoas: 0 };

const noIntervalo = (ids: string[], intervalo: { inicio: Date; fim: Date }) =>
  and(inArray(agendamento.servicoId, ids), gte(agendamento.inicio, intervalo.inicio), lt(agendamento.inicio, intervalo.fim));

/** Os números de cada serviço e do total (as pessoas do total são distintas entre os serviços). */
async function numeros(db: Leitor, ids: string[], intervalo: { inicio: Date; fim: Date }) {
  if (ids.length === 0) return { porServico: new Map<string, NumerosDoServico>(), total: ZERO };
  const contagens = {
    realizados: sql<number>`count(*) filter (where ${agendamento.estado} = 'concluido')::int`,
    faltas: sql<number>`count(*) filter (where ${agendamento.estado} = 'faltou')::int`,
    canceladosBloqueio: sql<number>`count(*) filter (where ${agendamento.estado} = 'cancelado' and ${agendamento.canceladoPorTipo} = 'bloqueio')::int`,
    cancelados: sql<number>`count(*) filter (where ${agendamento.estado} = 'cancelado')::int`,
    pessoas: sql<number>`count(distinct ${agendamento.pessoaAtendidaId}) filter (where ${agendamento.estado} = 'concluido')::int`,
  };
  const [linhas, [total]] = await Promise.all([
    db
      .select({ servicoId: agendamento.servicoId, ...contagens })
      .from(agendamento)
      .where(noIntervalo(ids, intervalo))
      .groupBy(agendamento.servicoId),
    db.select(contagens).from(agendamento).where(noIntervalo(ids, intervalo)),
  ]);
  const completar = (n: Omit<NumerosDoServico, "canceladosEquipe">): NumerosDoServico => ({ ...n, canceladosEquipe: n.cancelados - n.canceladosBloqueio });
  return {
    porServico: new Map(linhas.map(({ servicoId, ...n }) => [servicoId, completar(n)])),
    total: total ? completar(total) : ZERO,
  };
}

/** Realizados por dia ("2026-10-05") ou por mês ("2026-10"), no calendário da Bahia. */
async function realizadosPorChave(db: Leitor, ids: string[], intervalo: { inicio: Date; fim: Date }, agrupamento: "dia" | "mes") {
  if (ids.length === 0) return new Map<string, number>();
  // Constantes do código, escritas no SQL (sem parâmetro) para o GROUP BY casar com o SELECT.
  const formato = sql.raw(agrupamento === "dia" ? "'YYYY-MM-DD'" : "'YYYY-MM'");
  const chave = sql<string>`to_char(${agendamento.inicio} at time zone ${sql.raw(`'${FUSO}'`)}, ${formato})`;
  const linhas = await db
    .select({ chave, total: sql<number>`count(*)::int` })
    .from(agendamento)
    .where(and(noIntervalo(ids, intervalo), eq(agendamento.estado, "concluido")))
    .groupBy(chave);
  return new Map(linhas.map((l) => [l.chave, l.total]));
}

/** Quantos atendimentos do relatório ainda esperam a presença: os Pendentes de registro e os confirmados que já terminaram. */
async function aguardando(db: Leitor, ids: string[], intervalo: { inicio: Date; fim: Date }, agora: Date) {
  if (ids.length === 0) return { pendentes: 0, terminados: 0 };
  const [linha] = await db
    .select({
      pendentes: sql<number>`count(*) filter (where ${agendamento.estado} = 'pendente_registro')::int`,
      terminados: sql<number>`count(*) filter (where ${agendamento.estado} = 'confirmado')::int`,
    })
    .from(agendamento)
    .where(
      and(
        noIntervalo(ids, intervalo),
        or(eq(agendamento.estado, "pendente_registro"), and(eq(agendamento.estado, "confirmado"), lte(agendamento.fim, agora))),
      ),
    );
  return linha ?? { pendentes: 0, terminados: 0 };
}

export type LinhaDaLista = {
  id: string;
  inicio: Date;
  servico: string;
  pessoa: string;
  /** Nome do titular, quando a pessoa é dependente. */
  titular: string | null;
  /** A matrícula do titular (o dependente usa a do titular). */
  matricula: string | null;
  estado: "concluido" | "faltou" | "cancelado";
  excecao: boolean;
  /** Quem registrou a presença ou cancelou; “Bloqueio” no cancelado por bloqueio. */
  registradoPor: string | null;
  motivo: string | null;
};

/**
 * As linhas da Lista de atendimentos numa consulta só, ordenada (E69). A tela pede uma lista por vez, da mais
 * recente para a mais antiga e paginada; o arquivo exportado pede as três listas de uma vez, em ordem de horário.
 */
export async function linhasDaLista(
  db: Leitor,
  ids: string[],
  intervalo: { inicio: Date; fim: Date },
  { listas, ordem, limite, deslocamento = 0 }: { listas: readonly ListaDoRelatorio[]; ordem: "recentes" | "horario"; limite?: number; deslocamento?: number },
): Promise<LinhaDaLista[]> {
  if (ids.length === 0 || listas.length === 0) return [];
  const titular = alias(pessoaAtendida, "titular");
  const registrou = alias(pessoaEquipe, "registrou");
  const cancelou = alias(pessoaEquipe, "cancelou");
  const consulta = db
    .select({
      id: agendamento.id,
      inicio: agendamento.inicio,
      servico: servico.nome,
      pessoa: pessoaAtendida.nome,
      titular: titular.nome,
      matricula: sql<string | null>`coalesce(${titular.matricula}, ${pessoaAtendida.matricula})`,
      estado: agendamento.estado,
      excecao: agendamento.excecaoLimite,
      canceladoPorTipo: agendamento.canceladoPorTipo,
      registrou: registrou.nome,
      cancelou: cancelou.nome,
      motivo: agendamento.motivoCancelamento,
    })
    .from(agendamento)
    .innerJoin(servico, eq(servico.id, agendamento.servicoId))
    .innerJoin(pessoaAtendida, eq(pessoaAtendida.id, agendamento.pessoaAtendidaId))
    .leftJoin(titular, eq(titular.id, pessoaAtendida.titularId))
    .leftJoin(registrou, eq(registrou.id, agendamento.presencaPor))
    .leftJoin(cancelou, eq(cancelou.id, agendamento.canceladoPor))
    .where(and(noIntervalo(ids, intervalo), inArray(agendamento.estado, listas.map((l) => ESTADO_DA_LISTA[l]))))
    .orderBy(...(ordem === "recentes" ? [desc(agendamento.inicio), desc(agendamento.id)] : [asc(agendamento.inicio), asc(agendamento.id)]))
    .$dynamic();
  const linhas = await (limite === undefined ? consulta : consulta.limit(limite).offset(deslocamento));
  return linhas.map((l) => ({
    id: l.id,
    inicio: l.inicio,
    servico: l.servico,
    pessoa: l.pessoa,
    titular: l.titular,
    matricula: l.matricula,
    estado: l.estado as LinhaDaLista["estado"],
    excecao: l.excecao,
    registradoPor: l.estado === "cancelado" ? (l.canceladoPorTipo === "bloqueio" ? "Bloqueio" : l.cancelou) : l.registrou,
    motivo: l.estado === "cancelado" ? l.motivo : null,
  }));
}

export type Deps = { quem: QuemDaEquipe; agora?: () => Date };

export type EntradaDoRelatorio = { periodo: Periodo; servico?: EscolhaDeServico };

/** O que a tela e o arquivo mostram, sem a lista (que a tela pagina e o arquivo lê inteira). */
export async function lerRelatorio(db: Leitor, entrada: EntradaDoRelatorio, deps: Deps) {
  const agora = deps.agora?.() ?? new Date();
  const hoje = hojeNaBahia(agora);
  const { periodo } = entrada;
  const { escolha, opcoes, escolhidos } = await servicosDoRelatorio(db, deps.quem, entrada.servico);
  const ids = escolhidos.map((s) => s.id);
  const intervalo = intervaloUtc(periodo);
  const agrupamento = agrupamentoDoGrafico(periodo);
  const comparacao = comparacaoDoPeriodo(periodo, hoje);

  const [atual, porChave, anterior, espera] = await Promise.all([
    numeros(db, ids, intervalo),
    agrupamento ? realizadosPorChave(db, ids, intervalo, agrupamento) : Promise.resolve(new Map<string, number>()),
    comparacao ? numeros(db, ids, intervaloUtc(comparacao)) : Promise.resolve(null),
    aguardando(db, ids, intervalo, agora),
  ]);

  return {
    periodo,
    rotulo: rotuloDoPeriodo(periodo),
    hoje,
    emAndamento: incluiHoje(periodo, hoje),
    escolha,
    opcoes: opcoes.map(({ id, nome }) => ({ id, nome })),
    servicos: escolhidos.map(({ id, nome, icone, indisponivel }) => ({ id, nome, icone, indisponivel })),
    /** O Atendimento: os nomes dos seus serviços (para a linha “Você vê só os seus serviços”). */
    meus: escolhidos.filter((s) => s.responsaveisIds.includes(deps.quem.id)).map((s) => s.nome),
    total: atual.total,
    comparacao: comparacao && anterior ? { rotulo: comparacao.rotulo, realizados: anterior.total.realizados } : null,
    aguardando: espera,
    grafico: {
      agrupamento,
      barras: chavesDoGrafico(periodo).map((chave) => ({ chave, rotulo: rotuloDoEixo(chave), total: porChave.get(chave) ?? 0 })),
    },
    porServico: escolhidos.map((s) => ({ id: s.id, nome: s.nome, icone: s.icone, indisponivel: s.indisponivel, ...(atual.porServico.get(s.id) ?? ZERO) })),
    podeExportar: escolhidos.length > 0 && pode(deps.quem, "exportar", { tipo: "relatorio", servicos: escolhidos }),
    ids,
    intervalo,
  };
}

export type Relatorio = Awaited<ReturnType<typeof lerRelatorio>>;

/** A tela de Relatórios: os números e uma página da lista escolhida. */
export async function relatorioDeAtendimento(
  entrada: EntradaDoRelatorio & { lista?: ListaDoRelatorio; pagina?: number },
  deps: Deps,
) {
  const relatorio = await lerRelatorio(banco(), entrada, deps);
  const lista = entrada.lista ?? "realizados";
  const pagina = Math.max(1, Math.floor(entrada.pagina ?? 1));
  const totalDaLista = { realizados: relatorio.total.realizados, faltas: relatorio.total.faltas, cancelados: relatorio.total.cancelados }[lista];
  // Todas as páginas até a pedida (o “Ver mais” acrescenta embaixo).
  const linhas = await linhasDaLista(banco(), relatorio.ids, relatorio.intervalo, { listas: [lista], ordem: "recentes", limite: pagina * POR_PAGINA });
  return {
    ...semInterno(relatorio),
    lista: {
      tipo: lista,
      pagina,
      total: totalDaLista,
      temMais: linhas.length < totalDaLista,
      linhas: linhas.map((l) => ({ ...l, inicio: l.inicio.toISOString() })),
    },
  };
}

/** O relatório sem os ids e o intervalo, que só o servidor usa. */
function semInterno<T extends { ids: unknown; intervalo: unknown }>(relatorio: T): Omit<T, "ids" | "intervalo"> {
  const copia: Partial<T> = { ...relatorio };
  delete copia.ids;
  delete copia.intervalo;
  return copia as Omit<T, "ids" | "intervalo">;
}

export type TelaDoRelatorio = Awaited<ReturnType<typeof relatorioDeAtendimento>>;

/**
 * A conferência que o layout da Agenda faz antes da tela de carregando (para responder 403 de verdade a quem
 * digita o endereço com um serviço de outro responsável): "ok", "negado" ou "nao_encontrado".
 */
export async function conferirEscolhaDoRelatorio(quem: QuemDaEquipe, escolha: EscolhaDeServico | undefined): Promise<"ok" | "negado" | "nao_encontrado"> {
  try {
    await servicosDoRelatorio(banco(), quem, escolha);
    return "ok";
  } catch (erro) {
    if (erro instanceof SemPermissao) return "negado";
    if (erro instanceof ServicoNaoEncontrado) return "nao_encontrado";
    throw erro;
  }
}
