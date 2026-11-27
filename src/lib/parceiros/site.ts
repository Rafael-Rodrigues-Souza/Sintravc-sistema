import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { urlPublica } from "@/lib/armazenamento";
import { slugificar } from "@/lib/conteudos/publicar";
import { banco } from "@/lib/db";
import { categoria, midia, parceiro } from "@/lib/db/schema";
import { lerEnvArmazenamento } from "@/lib/env";

import { filtroNoSite } from "./comum";
import { linkDoSite, NOME_DO_PUBLICO, validoAteEmTexto, type Publico } from "./regras";

/** O parceiro como o cartão do site mostra (CA-US07.1). Só o que está no site agora (E64). */
export type ParceiroDoSite = {
  id: string;
  nome: string;
  descricao: string | null;
  logoUrl: string | null;
  categoriaNome: string | null;
  descontoPct: number;
  comoUsar: string | null;
  publico: string;
  /** "31/12/2026", ou null sem prazo. */
  validoAte: string | null;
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
      venceEm: parceiro.venceEm,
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
    descontoPct: l.descontoPct ?? 0,
    comoUsar: l.comoUsar,
    publico: NOME_DO_PUBLICO[l.publico as Publico],
    validoAte: l.venceEm ? validoAteEmTexto(l.venceEm) : null,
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

/** Os parceiros destes ids que estão no site agora (a Chamada da Home para um parceiro, E64). */
export async function parceirosNoSitePorIds(ids: string[], agora: Date = new Date()): Promise<Map<string, ParceiroDoSite>> {
  if (ids.length === 0) return new Map();
  const linhas = await selecionar().where(and(inArray(parceiro.id, ids), filtroNoSite(agora)));
  return new Map(linhas.map((l) => [l.id, paraOSite(l)]));
}
