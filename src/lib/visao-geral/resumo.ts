/**
 * Contadores, Editados recentemente e Próximas publicações da Visão geral (RF32, E74), sobre os
 * conteúdos (notícia, edital e acordo) que a pessoa pode ver. O arquivado fica fora (RN10).
 */
import { and, asc, count, desc, eq, gte, inArray, min, ne, sql } from "drizzle-orm";

import { podeNoConteudo, type TipoDeConteudo } from "@/lib/conteudos/tipo-do-conteudo";
import { banco } from "@/lib/db";
import { conteudo } from "@/lib/db/schema";
import { lerParametro } from "@/lib/parametros";
import { exigir, type QuemDaEquipe } from "@/lib/permissoes";

type Deps = { quem: QuemDaEquipe; agora?: Date };

export type Contadores = {
  noAr: number;
  publicadosEm7Dias: number;
  agendados: number;
  proximoAgendado: Date | null;
  rascunhos: number;
  rascunhosParados: number;
  diasParado: number;
  ocultos: number;
};

export type ConteudoResumido = {
  id: string;
  tipo: TipoDeConteudo;
  titulo: string;
  estado: (typeof conteudo.$inferSelect)["estado"];
  atualizadoEm: Date;
  agendadoPara: Date | null;
};

const DIA = 24 * 60 * 60 * 1000;

function tiposQueVe(quem: QuemDaEquipe): TipoDeConteudo[] {
  exigir(quem, "ver", { tipo: "visao_geral" });
  return (["noticia", "edital", "acordo"] as const).filter((tipo) => podeNoConteudo(quem, "ver", { tipo, autorId: "", jaPublicado: true }));
}

export async function contadoresPorEstado(deps: Deps): Promise<Contadores> {
  const tipos = tiposQueVe(deps.quem);
  const agora = deps.agora ?? new Date();
  const diasParado = await lerParametro("alerta.rascunho_parado_dias");
  const vazio: Contadores = { noAr: 0, publicadosEm7Dias: 0, agendados: 0, proximoAgendado: null, rascunhos: 0, rascunhosParados: 0, diasParado, ocultos: 0 };
  if (tipos.length === 0) return vazio;

  const semanaPassada = new Date(agora.getTime() - 7 * DIA);
  const paradoDesde = new Date(agora.getTime() - diasParado * DIA);
  const linhas = await banco()
    .select({
      estado: conteudo.estado,
      total: count(),
      recentes: count(sql`case when ${conteudo.publicadoEm} >= ${semanaPassada.toISOString()}::timestamptz then 1 end`),
      parados: count(sql`case when ${conteudo.atualizadoEm} < ${paradoDesde.toISOString()}::timestamptz then 1 end`),
      proximo: min(sql<Date>`case when ${conteudo.agendadoPara} >= ${agora.toISOString()}::timestamptz then ${conteudo.agendadoPara} end`),
    })
    .from(conteudo)
    .where(and(inArray(conteudo.tipo, tipos), ne(conteudo.estado, "arquivado")))
    .groupBy(conteudo.estado);

  const de = (estado: string) => linhas.find((l) => l.estado === estado);
  const proximo = de("agendado")?.proximo;
  return {
    noAr: de("publicado")?.total ?? 0,
    publicadosEm7Dias: de("publicado")?.recentes ?? 0,
    agendados: de("agendado")?.total ?? 0,
    proximoAgendado: proximo ? new Date(proximo) : null,
    rascunhos: de("rascunho")?.total ?? 0,
    rascunhosParados: de("rascunho")?.parados ?? 0,
    diasParado,
    ocultos: de("oculto")?.total ?? 0,
  };
}

const COLUNAS = {
  id: conteudo.id,
  tipo: conteudo.tipo,
  titulo: conteudo.titulo,
  estado: conteudo.estado,
  atualizadoEm: conteudo.atualizadoEm,
  agendadoPara: conteudo.agendadoPara,
};

/** Os 5 últimos conteúdos mexidos. */
export async function editadosRecentes(deps: Deps): Promise<ConteudoResumido[]> {
  const tipos = tiposQueVe(deps.quem);
  if (tipos.length === 0) return [];
  return banco()
    .select(COLUNAS)
    .from(conteudo)
    .where(and(inArray(conteudo.tipo, tipos), ne(conteudo.estado, "arquivado")))
    .orderBy(desc(conteudo.atualizadoEm), desc(conteudo.id))
    .limit(5);
}

/** Os 3 próximos agendados, do mais perto para o mais longe. */
export async function proximasPublicacoes(deps: Deps): Promise<ConteudoResumido[]> {
  const tipos = tiposQueVe(deps.quem);
  if (tipos.length === 0) return [];
  return banco()
    .select(COLUNAS)
    .from(conteudo)
    .where(and(inArray(conteudo.tipo, tipos), eq(conteudo.estado, "agendado"), gte(conteudo.agendadoPara, deps.agora ?? new Date())))
    .orderBy(asc(conteudo.agendadoPara), asc(conteudo.id))
    .limit(3);
}
