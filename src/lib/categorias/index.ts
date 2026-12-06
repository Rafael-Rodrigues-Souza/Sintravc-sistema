import { asc, eq, sql } from "drizzle-orm";

import { registrarAtividade } from "@/lib/atividade";
import { banco, type Transacao } from "@/lib/db";
import { categoria } from "@/lib/db/schema";
import { exigir, type QuemDaEquipe } from "@/lib/permissoes";

import { conferirCampos, descreverUsos, ESCOPO_DO_TIPO, ErroCategoria, type Escopo, NOME_DO_ESCOPO, type UsoDaCategoria } from "./regras";

export { CORES_DA_CATEGORIA, ESCOPOS, ErroCategoria, NOME_DO_ESCOPO, type CorDaCategoria, type Escopo } from "./regras";

type Deps = { quem: QuemDaEquipe };
type Executor = Transacao | ReturnType<typeof banco>;

/**
 * Onde cada categoria está em uso (E72): a cópia de trabalho do conteúdo em qualquer estado, a versão
 * que está no ar (pode ter outra categoria, e o site lê dela), o tema do episódio e a categoria do
 * parceiro. Versões antigas do histórico não contam: o restaurar trata a categoria que sumiu.
 */
async function usosPorCategoria(tx: Executor, id?: string): Promise<Map<string, UsoDaCategoria[]>> {
  const filtro = (coluna: ReturnType<typeof sql>) => (id ? sql`and ${coluna} = ${id}` : sql``);
  const rows = await tx.execute<{ categoria: string; tipo: UsoDaCategoria["tipo"]; estado: string }>(sql`
    select categoria, tipo, estado from (
      select c.categoria_id::text as categoria, c.tipo::text as tipo, c.estado::text as estado, c.id
        from conteudo c where c.categoria_id is not null ${filtro(sql`c.categoria_id::text`)}
      union
      select v.snapshot -> 'dados' ->> 'categoriaId', c.tipo::text, c.estado::text, c.id
        from conteudo c join conteudo_versao v on v.conteudo_id = c.id and v.versao = c.versao
        where v.snapshot -> 'dados' ->> 'categoriaId' is not null ${filtro(sql`v.snapshot -> 'dados' ->> 'categoriaId'`)}
      union all
      select e.tema_categoria_id::text, 'episodio', e.estado::text, e.id
        from episodio e where e.tema_categoria_id is not null ${filtro(sql`e.tema_categoria_id::text`)}
      union all
      select p.categoria_id::text, 'parceiro', p.estado::text, p.id
        from parceiro p where p.categoria_id is not null ${filtro(sql`p.categoria_id::text`)}
    ) usos
  `);
  const mapa = new Map<string, UsoDaCategoria[]>();
  for (const r of rows) mapa.set(r.categoria, [...(mapa.get(r.categoria) ?? []), { tipo: r.tipo, estado: r.estado }]);
  return mapa;
}

export type CategoriaDaLista = { id: string; nome: string; cor: string; escopos: Escopo[]; usos: number };

/** Configurações › Categorias: todas, na ordem do site, com quantos itens usam cada uma. */
export async function listarCategoriasComUsos(deps: Deps): Promise<CategoriaDaLista[]> {
  exigir(deps.quem, "ver", { tipo: "categoria" });
  const [linhas, usos] = await Promise.all([
    banco()
      .select({ id: categoria.id, nome: categoria.nome, cor: categoria.cor, escopos: categoria.escopos })
      .from(categoria)
      .orderBy(asc(categoria.ordem), asc(categoria.nome)),
    usosPorCategoria(banco()),
  ]);
  return linhas.map((l) => ({ ...l, usos: usos.get(l.id)?.length ?? 0 }));
}

async function conferirNomeLivre(tx: Transacao, nome: string, exceto?: string) {
  const [igual] = await tx
    .select({ id: categoria.id })
    .from(categoria)
    .where(sql`unaccent(lower(${categoria.nome})) = unaccent(lower(${nome})) ${exceto ? sql`and ${categoria.id} <> ${exceto}` : sql``}`);
  if (igual) throw new ErroCategoria("invalido", "Já existe uma categoria com esse nome.", "nome");
}

const ator = (deps: Deps) => ({ tipo: "pessoa" as const, id: deps.quem.id });

export async function criarCategoria(campos: unknown, deps: Deps): Promise<{ id: string }> {
  exigir(deps.quem, "gerenciar", { tipo: "categoria" });
  const dados = conferirCampos(campos);
  return banco().transaction(async (tx) => {
    await conferirNomeLivre(tx, dados.nome);
    const [criada] = await tx
      .insert(categoria)
      .values({ ...dados, ordem: sql`(select coalesce(max(${categoria.ordem}), 0) + 1 from ${categoria})` })
      .returning({ id: categoria.id });
    await registrarAtividade(tx, {
      ator: ator(deps),
      acao: "categoria.criar",
      area: "configuracoes",
      alvo: { tipo: "categoria", id: criada!.id, rotulo: dados.nome },
      detalhe: dados,
    });
    return criada!;
  });
}

async function travar(tx: Transacao, id: string) {
  const [atual] = await tx.select().from(categoria).where(eq(categoria.id, id)).for("update");
  if (!atual) throw new ErroCategoria("nao_encontrada", "Esta categoria não existe mais. Atualize a página.");
  return atual;
}

export async function editarCategoria(entrada: { id: string } & Record<string, unknown>, deps: Deps): Promise<void> {
  exigir(deps.quem, "gerenciar", { tipo: "categoria" });
  const dados = conferirCampos(entrada);
  await banco().transaction(async (tx) => {
    const atual = await travar(tx, entrada.id);
    const de = { nome: atual.nome, cor: atual.cor, escopos: atual.escopos };
    if (JSON.stringify(de) === JSON.stringify(dados)) return;
    if (dados.nome !== atual.nome) await conferirNomeLivre(tx, dados.nome, atual.id);

    const tirados = atual.escopos.filter((e) => !dados.escopos.includes(e));
    if (tirados.length > 0) {
      const usos = ((await usosPorCategoria(tx, atual.id)).get(atual.id) ?? []).filter((u) => tirados.includes(ESCOPO_DO_TIPO[u.tipo]));
      if (usos.length > 0) {
        const lugares = [...new Set(usos.map((u) => NOME_DO_ESCOPO[ESCOPO_DO_TIPO[u.tipo]]))].join(" e ");
        throw new ErroCategoria("em_uso", `Não dá para tirar ${lugares}: a categoria está em uso em ${descreverUsos(usos)}.`, "escopos");
      }
    }

    await tx.update(categoria).set(dados).where(eq(categoria.id, atual.id));
    await registrarAtividade(tx, {
      ator: ator(deps),
      acao: "categoria.editar",
      area: "configuracoes",
      alvo: { tipo: "categoria", id: atual.id, rotulo: dados.nome },
      detalhe: { de, para: dados },
    });
  });
}

/** Subir ou Descer uma posição (E72). Trava a lista toda e renumera, porque a ordem pode ter repetidos. */
export async function moverCategoria(entrada: { id: string; direcao: "subir" | "descer" }, deps: Deps): Promise<void> {
  exigir(deps.quem, "gerenciar", { tipo: "categoria" });
  await banco().transaction(async (tx) => {
    const todas = await tx
      .select({ id: categoria.id, nome: categoria.nome, ordem: categoria.ordem })
      .from(categoria)
      .orderBy(asc(categoria.ordem), asc(categoria.nome))
      .for("update");
    const de = todas.findIndex((c) => c.id === entrada.id);
    if (de < 0) throw new ErroCategoria("nao_encontrada", "Esta categoria não existe mais. Atualize a página.");
    const para = entrada.direcao === "subir" ? de - 1 : de + 1;
    if (para < 0 || para >= todas.length) return;

    [todas[de], todas[para]] = [todas[para]!, todas[de]!];
    for (const [i, c] of todas.entries()) {
      if (c.ordem !== i + 1) await tx.update(categoria).set({ ordem: i + 1 }).where(eq(categoria.id, c.id));
    }
    await registrarAtividade(tx, {
      ator: ator(deps),
      acao: "categoria.mover",
      area: "configuracoes",
      alvo: { tipo: "categoria", id: entrada.id, rotulo: todas[para]!.nome },
      detalhe: { direcao: entrada.direcao, de: de + 1, para: para + 1 },
    });
  });
}

/** Exclui a categoria sem uso (CA da #20). A linha fica travada enquanto os usos são contados. */
export async function excluirCategoria(entrada: { id: string }, deps: Deps): Promise<void> {
  exigir(deps.quem, "gerenciar", { tipo: "categoria" });
  await banco().transaction(async (tx) => {
    const atual = await travar(tx, entrada.id);
    const usos = (await usosPorCategoria(tx, atual.id)).get(atual.id) ?? [];
    if (usos.length > 0) {
      throw new ErroCategoria("em_uso", `Não dá para excluir: a categoria está em uso em ${descreverUsos(usos)}.`);
    }
    await tx.delete(categoria).where(eq(categoria.id, atual.id));
    await registrarAtividade(tx, {
      ator: ator(deps),
      acao: "categoria.excluir",
      area: "configuracoes",
      alvo: { tipo: "categoria", id: atual.id, rotulo: atual.nome },
      detalhe: { nome: atual.nome, cor: atual.cor, escopos: atual.escopos },
    });
  });
}

/**
 * Ao restaurar uma versão antiga (E72): se a categoria dela foi excluída ou saiu do lugar (escopo),
 * a versão volta sem categoria, em vez de ser recusada. Publicar já cobra a categoria.
 */
export async function tirarCategoriaQueSumiu<T extends { categoriaId: string | null }>(
  tx: Transacao,
  dados: T,
  escopo: Escopo,
): Promise<{ dados: T; categoriaRemovida: string | null }> {
  if (!dados.categoriaId) return { dados, categoriaRemovida: null };
  const [existe] = await tx
    .select({ id: categoria.id })
    .from(categoria)
    .where(sql`${categoria.id}::text = ${dados.categoriaId} and ${escopo} = any(${categoria.escopos})`);
  return existe ? { dados, categoriaRemovida: null } : { dados: { ...dados, categoriaId: null }, categoriaRemovida: dados.categoriaId };
}
