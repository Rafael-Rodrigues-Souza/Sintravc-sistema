/**
 * Busca global do painel (Ctrl K, RF33, E74): conteúdos, arquivos e categorias, cada grupo só para
 * quem pode vê-lo (lista de permitidas). As áreas do menu (“Ir para”) são filtradas na tela, a partir
 * do menu que já sai do pode().
 */
import { asc, sql } from "drizzle-orm";

import { editorDo } from "@/lib/conteudos/editor";
import { listarConteudos } from "@/lib/conteudos/listar";
import { rotuloDoConteudo, tiposQueVe } from "@/lib/conteudos/tipo-do-conteudo";
import { banco } from "@/lib/db";
import { categoria } from "@/lib/db/schema";
import { listarMidia } from "@/lib/midia/listar";
import { exigir, pode, type QuemDaEquipe } from "@/lib/permissoes";

export const MINIMO_DE_LETRAS = 2;
/** Limite técnico (E74): o termo é para achar um item, não um texto colado. */
const TAMANHO_MAXIMO_DO_TERMO = 100;
/** Por grupo: a busca é para pular direto ao item, não para listar tudo. */
const POR_GRUPO = 5;

export type ItemDaBusca = { id: string; rotulo: string; detalhe: string; href: string };
export type GrupoDaBusca = { grupo: "Conteúdos" | "Arquivos" | "Categorias"; itens: ItemDaBusca[] };

const NOME_DO_TIPO = { noticia: "Notícia", edital: "Edital", acordo: "Acordo" } as const;
const NOME_DO_ESTADO = { rascunho: "Rascunho", agendado: "Agendado", publicado: "Publicado", oculto: "Oculto", arquivado: "Arquivado" } as const;
const NOME_DA_MIDIA = { imagem: "Imagem", pdf: "PDF", documento: "Documento" } as const;

export async function buscarNoPainel(termoBruto: string, { quem }: { quem: QuemDaEquipe }): Promise<GrupoDaBusca[]> {
  exigir(quem, "ver", { tipo: "notificacao_painel" }); // a busca é de toda a equipe, como o sino
  const termo = termoBruto.trim().slice(0, TAMANHO_MAXIMO_DO_TERMO);
  if (termo.length < MINIMO_DE_LETRAS) return [];

  const veConteudo = tiposQueVe(quem).length > 0;
  const [conteudos, arquivos, categorias] = await Promise.all([
    veConteudo ? listarConteudos({ busca: termo }, { quem }).then((r) => r.itens.slice(0, POR_GRUPO)) : [],
    // Quem não vê a Mídia fica sem o grupo (listarMidia também confere e daria erro).
    pode(quem, "ver", { tipo: "midia" }) ? listarMidia({ busca: termo, porPagina: POR_GRUPO }, { quem }).then((r) => r.itens) : [],
    pode(quem, "ver", { tipo: "categoria" }) ? buscarCategorias(termo) : [],
  ]);

  const grupos: GrupoDaBusca[] = [
    {
      grupo: "Conteúdos",
      itens: conteudos.map((c) => ({
        id: c.id,
        rotulo: rotuloDoConteudo(c.tipo, c.titulo),
        detalhe: `${NOME_DO_TIPO[c.tipo]} · ${NOME_DO_ESTADO[c.estado]}`,
        href: editorDo(c.tipo, c.id),
      })),
    },
    {
      grupo: "Arquivos",
      itens: arquivos.map((m) => ({ id: m.id, rotulo: m.nomeArquivo, detalhe: NOME_DA_MIDIA[m.tipo], href: `/painel/midia?arquivo=${m.id}` })),
    },
    {
      grupo: "Categorias",
      itens: categorias.map((c) => ({ id: c.id, rotulo: c.nome, detalhe: "Categoria", href: "/painel/configuracoes?aba=categorias" })),
    },
  ];
  return grupos.filter((g) => g.itens.length > 0);
}

function buscarCategorias(termo: string) {
  const padrao = `%${termo.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return banco()
    .select({ id: categoria.id, nome: categoria.nome })
    .from(categoria)
    .where(sql`unaccent(${categoria.nome}) ilike unaccent(${padrao})`)
    .orderBy(asc(categoria.nome))
    .limit(POR_GRUPO);
}
