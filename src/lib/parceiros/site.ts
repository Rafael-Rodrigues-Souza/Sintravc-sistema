import { and, asc, eq, inArray, or, sql } from "drizzle-orm";

import { urlPublica } from "@/lib/armazenamento";
import { slugificar } from "@/lib/conteudos/publicar";
import { banco } from "@/lib/db";
import { categoria, midia, parceiro } from "@/lib/db/schema";
import { lerEnvArmazenamento } from "@/lib/env";

import { filtroNoSite } from "./comum";
import { linkDoSite, NOME_DO_PUBLICO, situacaoDo, textoDoDesconto, type Publico } from "./regras";

/**
 * O parceiro como o cartão do site mostra (CA-US07.1). Só o que está no site agora (E64). A data de
 * validade não vai ao site: só o painel e a T06 usam (E64).
 */
export type ParceiroDoSite = {
  id: string;
  nome: string;
  descricao: string | null;
  logoUrl: string | null;
  categoriaNome: string | null;
  /** O selo: “20% de desconto” ou, sem o valor divulgado, “Desconto para associados”. */
  desconto: string;
  comoUsar: string | null;
  publico: string;
  enderecoOuSite: string | null;
  /** O endereço é um site (http ou https): vira link. */
  site: string | null;
};

export type CategoriaDoSite = { slug: string; nome: string; total: number };

/** O slug da categoria na URL (`?categoria=saude`), como os temas do Rádio Chofer (E61). */
export const slugDaCategoria = (nome: string) => slugificar(nome, "categoria");

function selecionar() {
  return banco()
    .select({
      id: parceiro.id,
      nome: parceiro.nome,
      descricao: parceiro.descricao,
      logoChave: midia.chaveR2,
      categoriaNome: categoria.nome,
      descontoPct: parceiro.descontoPct,
      comoUsar: parceiro.comoUsar,
      publico: parceiro.publico,
      enderecoOuSite: parceiro.enderecoOuSite,
    })
    .from(parceiro)
    .leftJoin(midia, eq(midia.id, parceiro.logoMidiaId))
    .leftJoin(categoria, eq(categoria.id, parceiro.categoriaId));
}

type Linha = Awaited<ReturnType<ReturnType<typeof selecionar>["execute"]>>[number];

function paraOSite(l: Linha): ParceiroDoSite {
  const env = lerEnvArmazenamento();
  return {
    id: l.id,
    nome: l.nome,
    descricao: l.descricao,
    logoUrl: l.logoChave ? urlPublica(l.logoChave, env) : null,
    categoriaNome: l.categoriaNome,
    desconto: textoDoDesconto(l.descontoPct),
    comoUsar: l.comoUsar,
    publico: NOME_DO_PUBLICO[l.publico as Publico],
    enderecoOuSite: l.enderecoOuSite,
    site: linkDoSite(l.enderecoOuSite),
  };
}

/**
 * Os parceiros da página Benefícios: os que estão no site agora (o site segue o relógio, E64), em
 * ordem de nome, com as categorias que têm parceiro no site e a contagem de cada uma. Com a
 * categoria da URL (slug), só os dela; categoria sem parceiro dá a lista vazia.
 */
export async function parceirosDoSite(
  categoriaSlug: string | null,
  agora: Date = new Date(),
): Promise<{ itens: ParceiroDoSite[]; categorias: CategoriaDoSite[]; total: number }> {
  const linhas = await selecionar()
    .where(filtroNoSite(agora))
    .orderBy(asc(sql`lower(${parceiro.nome})`), asc(parceiro.id));
  const porCategoria = await banco()
    .select({ nome: categoria.nome, total: sql<number>`count(${parceiro.id})::int` })
    .from(categoria)
    .innerJoin(parceiro, eq(parceiro.categoriaId, categoria.id))
    .where(and(filtroNoSite(agora), sql`'beneficios' = any(${categoria.escopos})`))
    .groupBy(categoria.id)
    .orderBy(asc(categoria.ordem), asc(categoria.nome));
  const categorias = porCategoria.map((c) => ({ ...c, slug: slugDaCategoria(c.nome) }));
  const nome = categoriaSlug ? categorias.find((c) => c.slug === categoriaSlug)?.nome : null;
  const itens = categoriaSlug ? linhas.filter((l) => nome && l.categoriaNome === nome) : linhas;
  return { itens: itens.map(paraOSite), categorias, total: linhas.length };
}

/** Quais destes parceiros estão no site agora: a Chamada da Home para um parceiro (E64). */
export async function parceirosNoSite(ids: string[], agora: Date = new Date()): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const linhas = await banco().select({ id: parceiro.id }).from(parceiro).where(and(inArray(parceiro.id, ids), filtroNoSite(agora)));
  return new Set(linhas.map((l) => l.id));
}

/** Os parceiros destes ids que estão no site agora, como o cartão os mostra. */
export async function parceirosNoSitePorIds(ids: string[], agora: Date = new Date()): Promise<Map<string, ParceiroDoSite>> {
  if (ids.length === 0) return new Map();
  const linhas = await selecionar().where(and(inArray(parceiro.id, ids), filtroNoSite(agora)));
  return new Map(linhas.map((l) => [l.id, paraOSite(l)]));
}

/** Um parceiro na janela da Chamada: os que estão no site e os que uma Chamada já usa (E64). */
export type ParceiroDaChamada = { id: string; nome: string; noSite: boolean };

/**
 * Os parceiros que a janela da Chamada oferece: os que estão no site agora, mais os que alguma
 * Chamada já aponta (mesmo fora do site, para a janela dizer o nome e avisar), em ordem de nome.
 */
export async function parceirosParaAChamada(idsUsados: string[], agora: Date = new Date()): Promise<ParceiroDaChamada[]> {
  const usados = idsUsados.length ? inArray(parceiro.id, idsUsados) : undefined;
  const linhas = await banco()
    .select({ id: parceiro.id, nome: parceiro.nome, estado: parceiro.estado, comecaEm: parceiro.comecaEm, venceEm: parceiro.venceEm })
    .from(parceiro)
    .where(usados ? or(filtroNoSite(agora), usados) : filtroNoSite(agora))
    .orderBy(asc(sql`lower(${parceiro.nome})`), asc(parceiro.id));
  return linhas.map((l) => ({ id: l.id, nome: l.nome, noSite: situacaoDo(l, agora) === "no_site" }));
}
