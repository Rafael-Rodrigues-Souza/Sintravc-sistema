import { and, eq, isNotNull, or } from "drizzle-orm";

import { LINKS } from "@/components/site/navegacao";
import { enderecoPublicoDoConteudo } from "@/lib/conteudos/enderecos";
import { banco, type Transacao } from "@/lib/db";
import { conteudo, conteudoVersao } from "@/lib/db/schema";
import { noAr as documentoNoAr } from "@/lib/documentos-do-site/consultas";
import { noAr as noticiaNoAr } from "@/lib/noticias-do-site/consultas";

/**
 * Os endereços que o site novo responde (E75): servem ao mapa do site e à importação dos
 * redirecionamentos, que não deixa um endereço antigo esconder uma página nova.
 */

type Executor = Transacao | ReturnType<typeof banco>;

/** As páginas fixas do site, as mesmas do menu e do rodapé. */
export const PAGINAS_FIXAS: string[] = Object.values(LINKS).map((l) => l.href);

/**
 * As notícias e os documentos no ar, pelas mesmas regras das páginas do site (`noAr`).
 * `atualizadoEm` é a data da versão no ar.
 */
export async function conteudosNoAr(executor: Executor = banco()) {
  const linhas = await executor
    .select({ tipo: conteudo.tipo, slug: conteudo.slug, atualizadoEm: conteudoVersao.criadoEm })
    .from(conteudo)
    .innerJoin(conteudoVersao, and(eq(conteudoVersao.conteudoId, conteudo.id), eq(conteudoVersao.versao, conteudo.versao)))
    .where(or(noticiaNoAr, documentoNoAr("edital"), documentoNoAr("acordo")));
  return linhas.map((l) => ({ caminho: enderecoPublicoDoConteudo(l.tipo, l.slug!), atualizadoEm: l.atualizadoEm }));
}

/** O endereço de todo conteúdo que já ganhou slug, no ar ou não (oculto, arquivado, agendado): pode voltar ao ar. */
export async function enderecosDeConteudos(executor: Executor = banco()) {
  const linhas = await executor.select({ tipo: conteudo.tipo, slug: conteudo.slug }).from(conteudo).where(isNotNull(conteudo.slug));
  return linhas.map((l) => enderecoPublicoDoConteudo(l.tipo, l.slug!));
}
