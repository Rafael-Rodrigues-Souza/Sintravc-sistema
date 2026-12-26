import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import type { Transacao } from "@/lib/db";
import { categoria, midia } from "@/lib/db/schema";
import { quemVe } from "@/lib/midia/listar";
import type { QuemDaEquipe } from "@/lib/permissoes";

import { lerNoticia, retratoNoAr } from "./carregar";
import { limparCorpo, midiasDoCorpo, trocarEnderecosDasImagens } from "./corpo";
import { LIMITE_LINHA_FINA, LIMITE_MANCHETE, type DadosNoticia } from "./dados";
import { ehEnderecoDaWeb } from "./enderecos";
import { ErroConteudo } from "./erros";
import { ehJsonSimples } from "./json";

/** Tamanho máximo do corpo gravado (JSON do Tiptap). Uma notícia longa fica bem abaixo disso. */
export const LIMITE_CORPO_CARACTERES = 200_000;

/** Endereço público de um arquivo da Mídia, a partir da chave no armazenamento. */
export type UrlDoArquivo = (chaveR2: string) => string;

const texto = (maximo: number, mensagem: string) => z.string().trim().max(maximo, { error: mensagem });

const link = z.object({
  tipo: z.enum(["fonte", "anexo"]),
  titulo: texto(200, "O título do link pode ter até 200 caracteres."),
  url: z
    .string()
    .trim()
    .max(2000)
    .refine(ehEnderecoDaWeb, { error: "Confira o endereço do link. Ex.: https://www.planalto.gov.br" })
    .nullable(),
  midiaId: z.uuid().nullable(),
  visivel: z.boolean(),
});

/**
 * Formato aceito do rascunho (RF37). No rascunho tudo pode ficar vazio (E40); os limites valem
 * sempre. Os limites de manchete e linha fina são do spec §2.2; os outros só protegem o banco.
 */
const esquema = z.object({
  titulo: texto(LIMITE_MANCHETE, `A manchete pode ter até ${LIMITE_MANCHETE} caracteres.`),
  linhaFina: texto(LIMITE_LINHA_FINA, `A linha fina pode ter até ${LIMITE_LINHA_FINA} caracteres.`),
  lide: texto(2000, "O lide pode ter até 2.000 caracteres."),
  corpo: z.object({ type: z.literal("doc"), content: z.array(z.unknown()).optional() }),
  capaMidiaId: z.uuid().nullable(),
  capaAlt: texto(250, "O texto alternativo pode ter até 250 caracteres."),
  capaLegenda: texto(300, "A legenda e crédito pode ter até 300 caracteres."),
  assinatura: texto(120, "A assinatura pode ter até 120 caracteres."),
  local: texto(120, "O local pode ter até 120 caracteres."),
  categoriaId: z.uuid().nullable(),
  palavrasChave: z
    .array(texto(50, "Cada palavra-chave pode ter até 50 caracteres."))
    .max(20, { error: "Use até 20 palavras-chave." }),
  links: z.array(link).max(30, { error: "Use até 30 fontes, links e anexos." }),
});

/**
 * Confere os dados vindos da tela (não confiáveis) e devolve a versão limpa. Também confere no
 * banco: a categoria tem de ser de Notícias e as mídias têm de existir. O endereço das imagens do
 * corpo é refeito a partir da Mídia (E40). O arquivo novo tem de estar à vista de quem salva na
 * Mídia (`quemVe`, E96); o que já estava na cópia de trabalho ou no ar continua valendo. Com
 * `noticiaId`, a notícia já tem de estar travada na transação.
 */
export async function validarNoticia(
  tx: Transacao,
  entrada: DadosNoticia,
  urlDoArquivo: UrlDoArquivo,
  { quem, noticiaId }: { quem: QuemDaEquipe; noticiaId?: string },
): Promise<DadosNoticia> {
  if (!ehJsonSimples(entrada)) {
    // Ex.: atributos do ProseMirror enviados sem conversão chegam como referência temporária do React.
    const doCorpo = typeof entrada === "object" && entrada !== null && !ehJsonSimples((entrada as { corpo?: unknown }).corpo);
    throw new ErroConteudo(
      "invalido",
      "A tela mandou o texto num formato que o servidor não aceita. Atualize a página e tente de novo.",
      doCorpo ? "corpo" : undefined,
    );
  }
  if (JSON.stringify(entrada.corpo ?? null).length > LIMITE_CORPO_CARACTERES) {
    throw new ErroConteudo(
      "invalido",
      "O corpo da notícia ficou grande demais para salvar. Divida o texto em duas notícias.",
      "corpo",
    );
  }
  const validado = esquema.safeParse(entrada);
  if (!validado.success) {
    const problema = validado.error.issues[0]!;
    throw new ErroConteudo("invalido", problema.message, String(problema.path[0]));
  }
  const dados = { ...(validado.data as DadosNoticia), corpo: limparCorpo(validado.data.corpo) };
  dados.palavrasChave = [...new Set(dados.palavrasChave.filter(Boolean))];

  if (dados.categoriaId) {
    const [daNoticia] = await tx
      .select({ id: categoria.id })
      .from(categoria)
      .where(and(eq(categoria.id, dados.categoriaId), sql`'noticias' = any(${categoria.escopos})`));
    if (!daNoticia) {
      throw new ErroConteudo("invalido", "Escolha uma categoria de Notícias.", "categoriaId");
    }
  }

  const ids = midiasDaNoticia(dados);
  if (ids.length > 0) {
    const existentes = await tx
      .select({ id: midia.id, chaveR2: midia.chaveR2, visivel: sql<boolean>`${quemVe(quem) ?? sql`true`}` })
      .from(midia)
      .where(inArray(midia.id, ids));
    if (existentes.length !== ids.length) {
      throw new ErroConteudo("invalido", ARQUIVO_FORA_DA_MIDIA, "midia");
    }
    const escondidas = existentes.filter((m) => !m.visivel).map((m) => m.id);
    if (escondidas.length > 0) {
      const jaEstavam = noticiaId ? await midiasJaNaNoticia(tx, noticiaId) : new Set<string>();
      // A mesma mensagem de quem não acha o arquivo: não conta que ele existe (E96).
      if (escondidas.some((id) => !jaEstavam.has(id))) throw new ErroConteudo("invalido", ARQUIVO_FORA_DA_MIDIA, "midia", "midia_escondida");
    }
    const enderecos = new Map(existentes.map((m) => [m.id, { url: urlDoArquivo(m.chaveR2) }]));
    dados.corpo = trocarEnderecosDasImagens(dados.corpo, (id) => enderecos.get(id));
  }
  return dados;
}

const ARQUIVO_FORA_DA_MIDIA = "Um arquivo escolhido não está mais na Mídia. Escolha outro.";

/** O que a notícia já usa no banco: a cópia de trabalho e a versão no ar (E96). */
async function midiasJaNaNoticia(tx: Transacao, id: string) {
  const [copia, noAr] = await Promise.all([lerNoticia(tx, id), retratoNoAr(tx, id)]);
  return new Set([...(copia ? midiasDaNoticia(copia.dados) : []), ...(noAr ? midiasDaNoticia(noAr.dados) : [])]);
}

/** Todos os arquivos da Mídia que a notícia usa: capa, imagens do corpo e anexos (RN16). */
export function midiasDaNoticia(dados: DadosNoticia): string[] {
  const ids = [dados.capaMidiaId, ...midiasDoCorpo(dados.corpo), ...dados.links.map((l) => l.midiaId)];
  return [...new Set(ids.filter((id): id is string => !!id))];
}
