import { and, eq, inArray, isNotNull } from "drizzle-orm";

import { LINKS } from "@/components/site/navegacao";
import { enderecoPublicoDoConteudo } from "@/lib/conteudos/enderecos";
import { banco, type Transacao } from "@/lib/db";
import { conteudo, conteudoVersao } from "@/lib/db/schema";

/**
 * Os endereços que o site novo responde (E75): servem ao mapa do site e à importação dos
 * redirecionamentos, que não deixa um endereço antigo esconder uma página nova.
 */

/** As páginas fixas do site, as mesmas do menu e do rodapé. */
export const PAGINAS_FIXAS: string[] = Object.values(LINKS).map((l) => l.href);

/**
 * As notícias e os documentos no ar (a mesma regra do `noAr` de `noticias-do-site` e
 * `documentos-do-site`): publicados, com endereço e data. `atualizadoEm` é a data da versão no ar.
 */
export async function conteudosNoAr(executor: Transacao | ReturnType<typeof banco> = banco()) {
  const linhas = await executor
    .select({ tipo: conteudo.tipo, slug: conteudo.slug, atualizadoEm: conteudoVersao.criadoEm })
    .from(conteudo)
    .innerJoin(conteudoVersao, and(eq(conteudoVersao.conteudoId, conteudo.id), eq(conteudoVersao.versao, conteudo.versao)))
    .where(
      and(
        inArray(conteudo.tipo, ["noticia", "edital", "acordo"]),
        eq(conteudo.estado, "publicado"),
        isNotNull(conteudo.slug),
        isNotNull(conteudo.publicadoEm),
      ),
    );
  return linhas.map((l) => ({ caminho: enderecoPublicoDoConteudo(l.tipo, l.slug!), atualizadoEm: l.atualizadoEm }));
}
