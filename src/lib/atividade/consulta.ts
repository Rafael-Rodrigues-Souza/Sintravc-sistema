import { and, asc, desc, eq, gte, inArray, lt, sql, type SQL } from "drizzle-orm";

import { banco, type Transacao } from "@/lib/db";
import { agendamento, atividade, pessoaAtendida, pessoaEquipe, servico } from "@/lib/db/schema";
import { bahiaParaUtc, somarDias } from "@/lib/datas";
import type { Periodo } from "@/lib/periodo";
import { areasDoPainel, exigir, PERFIS, pode, type Perfil, type QuemDaEquipe } from "@/lib/permissoes";
import { ehUuid } from "@/lib/uuid";

import { enderecoParaAbrir } from "./alvos";
import { AREAS_DA_ATIVIDADE } from "./areas";

export { enderecoParaAbrir } from "./alvos";

/**
 * A leitura da tela Atividade (RF50, US31, E73). Tudo passa pelo servidor: `atividade.ver` para entrar e, para
 * quem não é o Administrador geral, só as áreas compartilhadas (`areas.ts`) que ele vê no painel e só as
 * pessoas cujo perfil vê alguma dessas áreas (lista de permitidas: uma área ou um perfil novo nunca aparece
 * por esquecimento). Do mais novo ao mais antigo, por (quando, id), com cursor pelo id e sem contar o total,
 * para funcionar com anos de registros.
 */

/** Quantos registros por vez na tela (limite técnico, E73). */
export const POR_VEZ = 50;

/** `"todas"` (só o ADM geral) ou a lista de áreas permitidas. */
export type AreasVisiveis = "todas" | readonly string[];

/** Uma opção de seletor: o valor e o nome que aparece. */
export type Opcao = { id: string; nome: string };

type Escopo = { areas: AreasVisiveis; perfis: readonly Perfil[] };

/** O que `quem` vê na Atividade: as áreas e os perfis das pessoas do seletor (os que veem pelo menos uma dessas áreas). */
function escopoDe(quem: QuemDaEquipe): Escopo {
  if (pode(quem, "ver_todas_as_areas", { tipo: "atividade" })) return { areas: "todas", perfis: PERFIS };
  const doPainel: readonly string[] = areasDoPainel(quem);
  const areas = AREAS_DA_ATIVIDADE.filter((a) => a.compartilhada && doPainel.includes(a.area)).map((a) => a.area);
  const perfis = PERFIS.filter((perfil) => areasDoPainel({ tipo: "equipe", id: "", perfil }).some((a) => areas.includes(a)));
  return { areas, perfis };
}

const podeVerArea = (areas: AreasVisiveis, area: string) => areas === "todas" || areas.includes(area);
/** Quem vê os registros de atendimento ganha os filtros Serviço e Pessoa atendida. */
const veAtendimento = (areas: AreasVisiveis) => podeVerArea(areas, "agenda");

/** A Atividade com atendimento (o ADM geral): o link “Ver na Atividade” da pessoa atendida (E73). */
export const veAtendimentoNaAtividade = (quem: QuemDaEquipe) => pode(quem, "ver", { tipo: "atividade" }) && veAtendimento(escopoDe(quem).areas);

export type FiltrosDaAtividade = {
  periodo: Periodo;
  area?: string;
  acao?: string;
  /** Id da pessoa da equipe ou "sistema". */
  pessoa?: string;
  servico?: string;
  atendida?: string;
};

export type RegistroDaAtividade = {
  id: string;
  quando: string;
  ator: { tipo: "pessoa" | "sistema" | "associado"; nome: string; perfil: Perfil | null };
  acao: string;
  area: string;
  alvoTipo: string;
  alvoId: string;
  alvoRotulo: string;
  detalhe: Record<string, unknown>;
  motivo: string | null;
};

/** Os registros de atendimento cujo agendamento tem `coluna` = `id` (o serviço ou a pessoa atendida). */
const doAgendamentoCom = (coluna: typeof agendamento.servicoId | typeof agendamento.pessoaAtendidaId, id: string) =>
  sql`(${atividade.alvoTipo} = 'agendamento' and ${atividade.alvoId} in (select ${agendamento.id}::text from ${agendamento} where ${coluna} = ${id}))`;

/** As cláusulas do `where` para os filtros, já com o escopo da pessoa. `null`: nada pode aparecer (lista vazia). */
function clausulasDosFiltros(quem: QuemDaEquipe, filtros: FiltrosDaAtividade): SQL[] | null {
  const { areas, perfis } = escopoDe(quem);
  const de = bahiaParaUtc(filtros.periodo.de, "00:00");
  const ate = bahiaParaUtc(somarDias(filtros.periodo.ate, 1), "00:00");
  if (!de || !ate) return null;
  const clausulas: SQL[] = [gte(atividade.quando, de), lt(atividade.quando, ate)];

  if (areas !== "todas") {
    if (areas.length === 0) return null;
    clausulas.push(inArray(atividade.area, [...areas]));
  }
  if (filtros.area) {
    if (!podeVerArea(areas, filtros.area)) return null;
    clausulas.push(eq(atividade.area, filtros.area));
  }
  if (filtros.acao) clausulas.push(eq(atividade.acao, filtros.acao));
  if (filtros.pessoa === "sistema") clausulas.push(eq(atividade.atorTipo, "sistema"));
  else if (filtros.pessoa) {
    if (!ehUuid(filtros.pessoa)) return null;
    clausulas.push(eq(atividade.atorId, filtros.pessoa));
    // Alguém fora do seletor Pessoa (um perfil que não vê nenhuma das áreas de quem consulta): lista vazia.
    if (areas !== "todas") {
      clausulas.push(sql`${filtros.pessoa} in (select ${pessoaEquipe.id}::text from ${pessoaEquipe} where ${inArray(pessoaEquipe.perfil, [...perfis])})`);
    }
  }

  // Sem ver atendimento, os dois filtros são ignorados (E73).
  if (veAtendimento(areas) && filtros.servico) {
    if (!ehUuid(filtros.servico)) return null;
    clausulas.push(sql`(
      (${atividade.alvoTipo} = 'servico' and ${atividade.alvoId} = ${filtros.servico})
      or ${doAgendamentoCom(agendamento.servicoId, filtros.servico)}
      or ${atividade.detalhe}->>'servico_id' = ${filtros.servico}
      or ${atividade.detalhe}->'servicos' @> jsonb_build_array(jsonb_build_object('id', ${filtros.servico}::text))
    )`);
  }
  if (veAtendimento(areas) && filtros.atendida) {
    if (!ehUuid(filtros.atendida)) return null;
    clausulas.push(sql`(
      (${atividade.alvoTipo} = 'pessoa_atendida' and ${atividade.alvoId} = ${filtros.atendida})
      or ${doAgendamentoCom(agendamento.pessoaAtendidaId, filtros.atendida)}
      or ${atividade.detalhe}->>'pessoa_atendida_id' = ${filtros.atendida}
    )`);
  }
  return clausulas;
}

const colunas = {
  id: atividade.id,
  quando: atividade.quando,
  atorTipo: atividade.atorTipo,
  nome: pessoaEquipe.nome,
  perfil: pessoaEquipe.perfil,
  acao: atividade.acao,
  area: atividade.area,
  alvoTipo: atividade.alvoTipo,
  alvoId: atividade.alvoId,
  alvoRotulo: atividade.alvoRotulo,
  detalhe: atividade.detalhe,
  motivo: atividade.motivo,
};

/** A consulta da lista, do mais novo ao mais antigo. Serve à tela (com limite) e à exportação (na transação dela, sem limite). */
function consultaDaLista(executor: Transacao | ReturnType<typeof banco>, clausulas: SQL[]) {
  return executor
    .select(colunas)
    .from(atividade)
    .leftJoin(pessoaEquipe, sql`${pessoaEquipe.id}::text = ${atividade.atorId}`)
    .where(and(...clausulas))
    .orderBy(desc(atividade.quando), desc(atividade.id))
    .$dynamic();
}

const NOME_DO_ATOR = { sistema: "Sistema", associado: "Associado" } as const;

function emRegistro(linha: Awaited<ReturnType<typeof consultaDaLista>>[number]): RegistroDaAtividade {
  return {
    id: linha.id,
    quando: linha.quando.toISOString(),
    ator: {
      tipo: linha.atorTipo,
      nome: linha.atorTipo === "pessoa" ? (linha.nome ?? "Pessoa removida") : NOME_DO_ATOR[linha.atorTipo],
      perfil: linha.perfil,
    },
    acao: linha.acao,
    area: linha.area,
    alvoTipo: linha.alvoTipo,
    alvoId: linha.alvoId,
    alvoRotulo: linha.alvoRotulo,
    detalhe: linha.detalhe,
    motivo: linha.motivo,
  };
}

/**
 * Uma página da lista. `depois` é o id do último registro da página anterior; a resposta traz o `depois` da
 * próxima, ou `null` no fim.
 */
export async function listarAtividade(
  quem: QuemDaEquipe,
  filtros: FiltrosDaAtividade,
  { depois, limite = POR_VEZ }: { depois?: string; limite?: number } = {},
): Promise<{ registros: RegistroDaAtividade[]; depois: string | null }> {
  exigir(quem, "ver", { tipo: "atividade" });
  const clausulas = clausulasDosFiltros(quem, filtros);
  if (!clausulas) return { registros: [], depois: null };
  if (depois) {
    if (!ehUuid(depois)) return { registros: [], depois: null };
    clausulas.push(sql`(${atividade.quando}, ${atividade.id}) < (select quando, id from atividade where id = ${depois}::uuid)`);
  }
  const linhas = await consultaDaLista(banco(), clausulas).limit(limite + 1);
  const registros = linhas.slice(0, limite).map(emRegistro);
  return { registros, depois: linhas.length > limite ? registros.at(-1)!.id : null };
}

/** Todos os registros dos filtros, sem limite, na transação da exportação (o período tem no máximo 366 dias). */
export async function registrosParaExportar(tx: Transacao, quem: QuemDaEquipe, filtros: FiltrosDaAtividade): Promise<RegistroDaAtividade[]> {
  const clausulas = clausulasDosFiltros(quem, filtros);
  return clausulas ? (await consultaDaLista(tx, clausulas)).map(emRegistro) : [];
}

export type DetalheDoRegistro = RegistroDaAtividade & { abrir: string | null };

/** Um registro, para o detalhe. Fora do escopo da pessoa, responde como inexistente (`null`). */
export async function lerRegistro(quem: QuemDaEquipe, id: string): Promise<DetalheDoRegistro | null> {
  exigir(quem, "ver", { tipo: "atividade" });
  if (!ehUuid(id)) return null;
  const [linha] = await consultaDaLista(banco(), [eq(atividade.id, id)]);
  if (!linha || !podeVerArea(escopoDe(quem).areas, linha.area)) return null;
  const registro = emRegistro(linha);
  return { ...registro, abrir: enderecoParaAbrir(quem, registro) };
}

export type OpcoesDosFiltros = {
  areas: Opcao[];
  acoes: string[];
  pessoas: Opcao[];
  servicos: Opcao[] | null;
  atendida: Opcao | null;
};

/**
 * O que os seletores oferecem: só as áreas visíveis; as ações já gravadas na área escolhida; as pessoas cujo
 * perfil vê alguma dessas áreas; e, a quem vê atendimento, os serviços e o nome da pessoa atendida do filtro.
 */
export async function opcoesDosFiltros(quem: QuemDaEquipe, filtros: Pick<FiltrosDaAtividade, "area" | "atendida">): Promise<OpcoesDosFiltros> {
  exigir(quem, "ver", { tipo: "atividade" });
  const { areas, perfis } = escopoDe(quem);
  const comAtendimento = veAtendimento(areas);
  const areaValida = filtros.area && podeVerArea(areas, filtros.area) ? filtros.area : null;
  const [acoes, pessoas, servicos, atendida] = await Promise.all([
    areaValida
      ? banco().selectDistinct({ acao: atividade.acao }).from(atividade).where(eq(atividade.area, areaValida)).orderBy(asc(atividade.acao))
      : Promise.resolve([]),
    banco()
      .select({ id: pessoaEquipe.id, nome: pessoaEquipe.nome })
      .from(pessoaEquipe)
      .where(inArray(pessoaEquipe.perfil, [...perfis]))
      .orderBy(asc(pessoaEquipe.nome)),
    comAtendimento ? banco().select({ id: servico.id, nome: servico.nome }).from(servico).orderBy(asc(servico.nome)) : Promise.resolve(null),
    comAtendimento && ehUuid(filtros.atendida)
      ? banco().select({ id: pessoaAtendida.id, nome: pessoaAtendida.nome }).from(pessoaAtendida).where(eq(pessoaAtendida.id, filtros.atendida))
      : Promise.resolve([]),
  ]);
  return {
    areas: AREAS_DA_ATIVIDADE.filter((a) => podeVerArea(areas, a.area)).map((a) => ({ id: a.area, nome: a.rotulo })),
    acoes: acoes.map((a) => a.acao),
    pessoas,
    servicos,
    atendida: atendida[0] ?? null,
  };
}
