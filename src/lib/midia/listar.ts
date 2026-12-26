import { and, count, desc, eq, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";

import { banco } from "@/lib/db";
import { conteudo, conteudoVersao, midia, midiaUso, pessoaEquipe } from "@/lib/db/schema";
import { exigir, pode, type Quem, type QuemDaEquipe } from "@/lib/permissoes";

import type { UsoDaMidia } from "./erros";
import type { TipoMidia } from "./preparar";
import { usosDasMidias } from "./usos";

export const FILTROS = ["todos", "imagens", "pdfs", "documentos", "sem_alt"] as const;
export type FiltroMidia = (typeof FILTROS)[number];

export type ItemMidia = {
  id: string;
  chaveR2: string;
  nomeArquivo: string;
  tipo: TipoMidia;
  mime: string;
  largura: number | null;
  altura: number | null;
  bytes: number;
  paginas: number | null;
  alt: string | null;
  legenda: string | null;
  criadoEm: Date;
  enviadoPor: string;
  usos: number;
};

/** Imagem sem texto alternativo (vazio ou só espaços): não pode ser publicada (RN15). */
export const semAlt = and(eq(midia.tipo, "imagem"), or(isNull(midia.alt), sql`btrim(${midia.alt}) = ''`));

/**
 * O PDF do editor de documento só aparece para quem edita documento (E65) até estar numa versão publicada de edital
 * ou acordo (RN08, RN12, E95). Vale para listar, contar, abrir, editar e excluir.
 */
export function quemVe(quem: Quem): SQL | undefined {
  if (pode(quem, "editar", { tipo: "documento" })) return undefined;
  const publicados = banco()
    .select({ id: sql`${conteudoVersao.snapshot}->'dados'->>'pdfMidiaId'` })
    .from(conteudoVersao)
    .innerJoin(conteudo, and(eq(conteudo.id, conteudoVersao.conteudoId), ne(conteudo.tipo, "noticia")));
  return or(eq(midia.pdfDeDocumento, false), inArray(sql`${midia.id}::text`, publicados));
}

const CONDICAO: Record<FiltroMidia, SQL | undefined> = {
  todos: undefined,
  imagens: eq(midia.tipo, "imagem"),
  pdfs: eq(midia.tipo, "pdf"),
  documentos: eq(midia.tipo, "documento"),
  sem_alt: semAlt,
};

/** Busca no nome, no texto alternativo e na legenda, sem diferença de acento nem de maiúsculas. */
function condicaoDaBusca(busca: string | undefined): SQL | undefined {
  const termo = busca?.trim();
  if (!termo) return undefined;
  const padrao = `%${termo.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const campo = sql`unaccent(concat_ws(' ', ${midia.nomeArquivo}, ${midia.alt}, ${midia.legenda}))`;
  return sql`${campo} ilike unaccent(${padrao})`;
}

/** Colunas da grade e dos detalhes (com o nome de quem enviou, via join em pessoa_equipe). */
const COLUNAS = {
  id: midia.id,
  chaveR2: midia.chaveR2,
  nomeArquivo: midia.nomeArquivo,
  tipo: midia.tipo,
  mime: midia.mime,
  largura: midia.largura,
  altura: midia.altura,
  bytes: midia.bytes,
  paginas: midia.paginas,
  alt: midia.alt,
  legenda: midia.legenda,
  criadoEm: midia.criadoEm,
  enviadoPor: pessoaEquipe.nome,
};

export const POR_PAGINA = 48;

/** A grade da Mídia: do mais novo para o mais antigo, com filtro, busca e páginas. */
export async function listarMidia(
  opcoes: { filtro?: FiltroMidia; busca?: string; pagina?: number; porPagina?: number },
  { quem }: { quem: QuemDaEquipe },
): Promise<{ itens: ItemMidia[]; total: number }> {
  exigir(quem, "ver", { tipo: "midia" });
  const porPagina = opcoes.porPagina ?? POR_PAGINA;
  const pagina = Math.max(1, opcoes.pagina ?? 1);
  const onde = and(quemVe(quem), CONDICAO[opcoes.filtro ?? "todos"], condicaoDaBusca(opcoes.busca));
  const usosPorMidia = banco()
    .$with("usos_por_midia")
    .as(banco().select({ midiaId: midiaUso.midiaId, total: count().as("total") }).from(midiaUso).groupBy(midiaUso.midiaId));

  const [linhas, [contagem]] = await Promise.all([
    banco()
      .with(usosPorMidia)
      .select({ ...COLUNAS, usos: sql<number>`coalesce(${usosPorMidia.total}, 0)::int` })
      .from(midia)
      .innerJoin(pessoaEquipe, eq(pessoaEquipe.id, midia.enviadoPor))
      .leftJoin(usosPorMidia, eq(usosPorMidia.midiaId, midia.id))
      .where(onde)
      .orderBy(desc(midia.criadoEm), desc(midia.id))
      .limit(porPagina)
      .offset((pagina - 1) * porPagina),
    banco().select({ total: count() }).from(midia).where(onde),
  ]);
  return { itens: linhas, total: contagem?.total ?? 0 };
}

/** Os números das abas: Todos, Imagens, PDFs, Documentos e Sem texto alternativo. */
export async function contarMidia({ quem }: { quem: QuemDaEquipe }) {
  const [linha] = await banco()
    .select({
      todos: count(),
      imagens: count(sql`case when ${midia.tipo} = 'imagem' then 1 end`),
      pdfs: count(sql`case when ${midia.tipo} = 'pdf' then 1 end`),
      documentos: count(sql`case when ${midia.tipo} = 'documento' then 1 end`),
      semAlt: count(sql`case when ${semAlt} then 1 end`),
    })
    .from(midia)
    .where(quemVe(quem));
  return linha ?? { todos: 0, imagens: 0, pdfs: 0, documentos: 0, semAlt: 0 };
}

/**
 * Só o nome dos arquivos, sem conferir quem vê: para o anexo que já está na notícia e que a pessoa
 * não vê na Mídia (E96). Quem chama passa só ids lidos do banco.
 */
export async function nomesDosArquivos(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const linhas = await banco().select({ id: midia.id, nomeArquivo: midia.nomeArquivo }).from(midia).where(inArray(midia.id, ids));
  return new Map(linhas.map((l) => [l.id, l.nomeArquivo]));
}

/** O painel "Detalhes do arquivo", com a lista "Usado em". */
export async function detalharMidia(
  id: string,
  { quem }: { quem: QuemDaEquipe },
): Promise<(Omit<ItemMidia, "usos"> & { usos: UsoDaMidia[] }) | undefined> {
  const [linha] = await banco()
    .select(COLUNAS)
    .from(midia)
    .innerJoin(pessoaEquipe, eq(pessoaEquipe.id, midia.enviadoPor))
    .where(and(eq(midia.id, id), quemVe(quem)));
  if (!linha) return undefined;
  const usos = (await usosDasMidias([id])).get(id) ?? [];
  return { ...linha, usos };
}
