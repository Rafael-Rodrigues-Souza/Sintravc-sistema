import { and, asc, desc, eq, gte, inArray, lt, sql, type SQL } from "drizzle-orm";

import { banco, type Transacao } from "@/lib/db";
import { atividade, pessoaAtendida, pessoaEquipe, servico } from "@/lib/db/schema";
import { bahiaParaUtc, somarDias } from "@/lib/datas";
import { editorDo } from "@/lib/conteudos/tipo-do-conteudo";
import type { Periodo } from "@/lib/periodo";
import { areasDoPainel, exigir, pode, type Perfil, type QuemDaEquipe } from "@/lib/permissoes";

import { NOME_DA_AREA } from "./textos";

/**
 * A leitura da tela Atividade (RF50, US31, E73). Tudo passa pelo servidor: `atividade.ver` para entrar e, para
 * quem não é o Administrador geral, só as áreas de AREAS_COMPARTILHADAS que ele vê no painel (lista de
 * permitidas: uma área nova nunca aparece por esquecimento). Do mais novo ao mais antigo, por (quando, id),
 * com cursor pelo id e sem contar o total, para funcionar com anos de registros.
 */

/** Quantos registros por vez na tela (limite técnico, E73). */
export const POR_VEZ = 50;

/** As áreas cujo registro quem vê a área no painel também vê na Atividade (E73). As outras, só o ADM geral. */
const AREAS_COMPARTILHADAS = ["conteudos", "comunicados", "radio", "pagina_inicial", "beneficios", "midia", "configuracoes"] as const;

/** As áreas da Atividade que `quem` vê: `"todas"` (ADM geral) ou a lista de permitidas. */
export function areasVisiveis(quem: QuemDaEquipe): "todas" | string[] {
  if (pode(quem, "ver_todas_as_areas", { tipo: "atividade" })) return "todas";
  const doPainel: readonly string[] = areasDoPainel(quem);
  return AREAS_COMPARTILHADAS.filter((area) => doPainel.includes(area));
}

const podeVerArea = (visiveis: "todas" | string[], area: string) => visiveis === "todas" || visiveis.includes(area);
/** Quem vê os registros de atendimento ganha os filtros Serviço e Pessoa atendida. */
const veAtendimento = (visiveis: "todas" | string[]) => podeVerArea(visiveis, "agenda");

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

const ehUuid = (texto: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(texto);

/** As condições dos filtros, já com o escopo da pessoa. `null`: o filtro não pode trazer nada (lista vazia). */
export function condicoes(quem: QuemDaEquipe, f: FiltrosDaAtividade): SQL[] | null {
  const visiveis = areasVisiveis(quem);
  const de = bahiaParaUtc(f.periodo.de, "00:00");
  const ate = bahiaParaUtc(somarDias(f.periodo.ate, 1), "00:00");
  if (!de || !ate) return null;
  const lista: SQL[] = [gte(atividade.quando, de), lt(atividade.quando, ate)];

  if (visiveis !== "todas") {
    if (visiveis.length === 0) return null;
    lista.push(inArray(atividade.area, visiveis));
  }
  if (f.area) {
    if (!podeVerArea(visiveis, f.area)) return null;
    lista.push(eq(atividade.area, f.area));
  }
  if (f.acao) lista.push(eq(atividade.acao, f.acao));
  if (f.pessoa === "sistema") lista.push(eq(atividade.atorTipo, "sistema"));
  else if (f.pessoa) lista.push(eq(atividade.atorId, f.pessoa));

  // Sem ver atendimento, os dois filtros são ignorados (E73).
  if (veAtendimento(visiveis) && f.servico) {
    if (!ehUuid(f.servico)) return null;
    lista.push(sql`(
      (${atividade.alvoTipo} = 'servico' and ${atividade.alvoId} = ${f.servico})
      or (${atividade.alvoTipo} = 'agendamento' and ${atividade.alvoId} in (select id::text from agendamento where servico_id = ${f.servico}::uuid))
      or ${atividade.detalhe}->>'servico_id' = ${f.servico}
      or ${atividade.detalhe}->'servicos' @> jsonb_build_array(jsonb_build_object('id', ${f.servico}::text))
    )`);
  }
  if (veAtendimento(visiveis) && f.atendida) {
    if (!ehUuid(f.atendida)) return null;
    lista.push(sql`(
      (${atividade.alvoTipo} = 'pessoa_atendida' and ${atividade.alvoId} = ${f.atendida})
      or (${atividade.alvoTipo} = 'agendamento' and ${atividade.alvoId} in (select id::text from agendamento where pessoa_atendida_id = ${f.atendida}::uuid))
      or ${atividade.detalhe}->>'pessoa_atendida_id' = ${f.atendida}
    )`);
  }
  return lista;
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


const NOME_DO_ATOR = { sistema: "Sistema", associado: "Associado" } as const;

export function emRegistro(l: Awaited<ReturnType<typeof consultaDaLista>>[number]): RegistroDaAtividade {
  return {
    id: l.id,
    quando: l.quando.toISOString(),
    ator: { tipo: l.atorTipo, nome: l.atorTipo === "pessoa" ? (l.nome ?? "Pessoa removida") : NOME_DO_ATOR[l.atorTipo], perfil: l.perfil },
    acao: l.acao,
    area: l.area,
    alvoTipo: l.alvoTipo,
    alvoId: l.alvoId,
    alvoRotulo: l.alvoRotulo,
    detalhe: l.detalhe,
    motivo: l.motivo,
  };
}

/** A consulta da lista, do mais novo ao mais antigo. Serve à tela (com limite) e à exportação (sem). */
export function consultaDaLista(executor: Transacao | ReturnType<typeof banco>, onde: SQL[]) {
  return executor
    .select(colunas)
    .from(atividade)
    .leftJoin(pessoaEquipe, sql`${pessoaEquipe.id}::text = ${atividade.atorId}`)
    .where(and(...onde))
    .orderBy(desc(atividade.quando), desc(atividade.id))
    .$dynamic();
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
  const onde = condicoes(quem, filtros);
  if (!onde) return { registros: [], depois: null };
  if (depois) {
    if (!ehUuid(depois)) return { registros: [], depois: null };
    onde.push(sql`(${atividade.quando}, ${atividade.id}) < (select quando, id from atividade where id = ${depois}::uuid)`);
  }
  const linhas = await consultaDaLista(banco(), onde).limit(limite + 1);
  const registros = linhas.slice(0, limite).map(emRegistro);
  return { registros, depois: linhas.length > limite ? registros.at(-1)!.id : null };
}

export type DetalheDoRegistro = RegistroDaAtividade & { abrir: string | null };

/** Um registro, para o detalhe. Fora do escopo da pessoa, responde como inexistente (`null`). */
export async function lerRegistro(quem: QuemDaEquipe, id: string): Promise<DetalheDoRegistro | null> {
  exigir(quem, "ver", { tipo: "atividade" });
  if (!ehUuid(id)) return null;
  const visiveis = areasVisiveis(quem);
  const [linha] = await consultaDaLista(banco(), [eq(atividade.id, id)]);
  if (!linha || !podeVerArea(visiveis, linha.area)) return null;
  const registro = emRegistro(linha);
  return { ...registro, abrir: enderecoParaAbrir(quem, registro) };
}

/** Onde o “Abrir” leva, por tipo do alvo, e a permissão de ver que ele exige. */
const ABRIR: Record<string, { ver: (quem: QuemDaEquipe) => boolean; endereco: (id: string) => string }> = {
  noticia: { ver: (q) => pode(q, "ver", { tipo: "noticia" }), endereco: (id) => editorDo("noticia", id) },
  edital: { ver: (q) => pode(q, "ver", { tipo: "documento" }), endereco: (id) => editorDo("edital", id) },
  acordo: { ver: (q) => pode(q, "ver", { tipo: "documento" }), endereco: (id) => editorDo("acordo", id) },
  comunicado: { ver: (q) => pode(q, "ver", { tipo: "comunicado" }), endereco: () => "/painel/comunicados" },
  episodio: { ver: (q) => pode(q, "ver", { tipo: "radio" }), endereco: () => "/painel/radio" },
  destaque: { ver: (q) => pode(q, "ver", { tipo: "pagina_inicial" }), endereco: () => "/painel/pagina-inicial" },
  pagina_inicial: { ver: (q) => pode(q, "ver", { tipo: "pagina_inicial" }), endereco: () => "/painel/pagina-inicial" },
  parceiro: { ver: (q) => pode(q, "ver", { tipo: "beneficio" }), endereco: () => "/painel/beneficios" },
  midia: { ver: (q) => pode(q, "ver", { tipo: "midia" }), endereco: () => "/painel/midia" },
  categoria: { ver: (q) => pode(q, "ver", { tipo: "categoria" }), endereco: () => "/painel/configuracoes" },
  config_site: { ver: (q) => pode(q, "ver", { tipo: "config_site" }), endereco: () => "/painel/configuracoes" },
  servico: { ver: (q) => pode(q, "ver", { tipo: "servico", responsaveisIds: [] }), endereco: () => "/painel/servicos" },
  pessoa_equipe: { ver: (q) => pode(q, "ver", { tipo: "equipe" }), endereco: () => "/painel/equipe" },
  pessoa_atendida: { ver: (q) => pode(q, "ver", { tipo: "pessoa_atendida" }), endereco: (id) => `/painel/agenda/pessoas/${id}` },
  bloqueio: { ver: (q) => pode(q, "ver", { tipo: "agenda" }), endereco: () => "/painel/agenda/bloqueios" },
};

/** O endereço do “Abrir” do detalhe, só se a pessoa pode ver o tipo do alvo (E73). O excluído não abre. */
export function enderecoParaAbrir(quem: QuemDaEquipe, r: { acao: string; alvoTipo: string; alvoId: string }): string | null {
  const destino = Object.hasOwn(ABRIR, r.alvoTipo) ? ABRIR[r.alvoTipo]! : null;
  if (!destino || r.acao.endsWith(".excluir")) return null;
  return destino.ver(quem) ? destino.endereco(r.alvoId) : null;
}

export type OpcoesDosFiltros = {
  areas: { valor: string; nome: string }[];
  acoes: string[];
  pessoas: { id: string; nome: string }[];
  servicos: { id: string; nome: string }[] | null;
  atendida: { id: string; nome: string } | null;
};

/** O que os seletores oferecem: só as áreas visíveis; as ações já gravadas na área escolhida; e, a quem vê atendimento, os serviços. */
export async function opcoesDosFiltros(quem: QuemDaEquipe, filtros: Pick<FiltrosDaAtividade, "area" | "atendida">): Promise<OpcoesDosFiltros> {
  exigir(quem, "ver", { tipo: "atividade" });
  const visiveis = areasVisiveis(quem);
  const comAtendimento = veAtendimento(visiveis);
  const areaValida = filtros.area && podeVerArea(visiveis, filtros.area) ? filtros.area : null;
  const [acoes, pessoas, servicos, atendida] = await Promise.all([
    areaValida
      ? banco().selectDistinct({ acao: atividade.acao }).from(atividade).where(eq(atividade.area, areaValida)).orderBy(asc(atividade.acao))
      : Promise.resolve([]),
    banco().select({ id: pessoaEquipe.id, nome: pessoaEquipe.nome }).from(pessoaEquipe).orderBy(asc(pessoaEquipe.nome)),
    comAtendimento ? banco().select({ id: servico.id, nome: servico.nome }).from(servico).orderBy(asc(servico.nome)) : Promise.resolve(null),
    comAtendimento && filtros.atendida && ehUuid(filtros.atendida)
      ? banco().select({ id: pessoaAtendida.id, nome: pessoaAtendida.nome }).from(pessoaAtendida).where(eq(pessoaAtendida.id, filtros.atendida))
      : Promise.resolve([]),
  ]);
  return {
    areas: Object.keys(NOME_DA_AREA)
      .filter((area) => podeVerArea(visiveis, area))
      .map((valor) => ({ valor, nome: NOME_DA_AREA[valor]! })),
    acoes: acoes.map((a) => a.acao),
    pessoas,
    servicos,
    atendida: atendida[0] ?? null,
  };
}
