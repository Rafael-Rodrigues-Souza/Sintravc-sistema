import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";

import { banco, type Transacao } from "@/lib/db";
import { categoria, midia, midiaUso, parceiro } from "@/lib/db/schema";
import { lerParametro } from "@/lib/parametros";
import { exigir, type QuemDaEquipe } from "@/lib/permissoes";
import type { Fila } from "@/lib/tarefas/fila";

import { filtroCategoriaDeBeneficios, marcarPublicado, registrarAtividadeDoParceiro, travarParceiro, type LinhaParceiro } from "./comum";
import {
  comecaNoFuturo,
  conferirCampos,
  diasParaVencer,
  ESTADOS_PROGRAMADOS,
  estaProgramado,
  ErroParceiro,
  parceiroNaoEncontrado,
  situacaoDo,
  venceEmBreve,
  type Aba,
  type CamposParceiro,
  type DadosParceiro,
  type EstadoParceiro,
  type ModoDeSalvar,
  type Publico,
  type Situacao,
} from "./regras";

export type { LinhaParceiro };

export type Deps = {
  quem: QuemDaEquipe;
  /** Relógio (os testes passam um fixo). */
  agora?: Date;
};
export type DepsComFila = Deps & { fila: Fila };

const RECURSO = { tipo: "beneficio" } as const;
const iso = (d: Date | null) => d?.toISOString() ?? null;

// --- Peças internas -------------------------------------------------------------------------

async function travar(tx: Transacao, id: string): Promise<LinhaParceiro> {
  const atual = await travarParceiro(tx, id);
  if (!atual) throw parceiroNaoEncontrado();
  return atual;
}

/** A categoria tem de ter o escopo Benefícios (P1). */
async function conferirCategoria(tx: Transacao, categoriaId: string | null) {
  if (!categoriaId) return;
  const [achada] = await tx
    .select({ id: categoria.id })
    .from(categoria)
    .where(and(eq(categoria.id, categoriaId), filtroCategoriaDeBeneficios()));
  if (!achada) throw new ErroParceiro("Escolha uma categoria da lista.", "categoria");
}

/**
 * O logo é uma imagem da Mídia de até `beneficios.logo_maximo_bytes` (R7, E64). O texto alternativo
 * no site é “Logo de <nome>”, porque o nome já é obrigatório (RN15).
 */
async function conferirLogo(tx: Transacao, logoMidiaId: string | null) {
  if (!logoMidiaId) return;
  const [arquivo] = await tx.select({ tipo: midia.tipo, bytes: midia.bytes }).from(midia).where(eq(midia.id, logoMidiaId));
  if (arquivo?.tipo !== "imagem") throw new ErroParceiro("Escolha uma imagem da Mídia para o logo.", "logo");
  const maximo = await lerParametro("beneficios.logo_maximo_bytes");
  if (arquivo.bytes > maximo) {
    const mb = (maximo / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    throw new ErroParceiro(`O logo pode ter até ${mb} MB. Escolha um arquivo menor.`, "logo");
  }
}

/** Mantém o MidiaUso do logo (RN16): enquanto for o logo, a imagem não pode ser excluída. */
async function gravarUsoDoLogo(tx: Transacao, id: string, logoMidiaId: string | null) {
  await tx.delete(midiaUso).where(and(eq(midiaUso.donoTipo, "parceiro"), eq(midiaUso.donoId, id)));
  if (logoMidiaId) await tx.insert(midiaUso).values({ midiaId: logoMidiaId, donoTipo: "parceiro", donoId: id });
}

/** Põe na fila as viradas do período (T06): entrar no começo (se ainda não entrou) e vencer. */
async function agendarViradas(tx: Transacao, fila: Fila, id: string, estado: EstadoParceiro, dados: DadosParceiro) {
  if (estado === "agendado" && dados.comecaEm) await fila.agendarParceiro(tx, { parceiroId: id, virada: "entrar", para: dados.comecaEm });
  if (estado !== "rascunho" && dados.venceEm) await fila.agendarParceiro(tx, { parceiroId: id, virada: "vencer", para: dados.venceEm });
}

async function limitesDoParceiro() {
  const [descricaoMax, comoUsarMax] = await Promise.all([
    lerParametro("beneficios.descricao_maximo"),
    lerParametro("beneficios.como_usar_maximo"),
  ]);
  return { descricaoMax, comoUsarMax };
}

// --- Salvar ---------------------------------------------------------------------------------

export type ResultadoSalvar = { id: string; situacao: Situacao };

/**
 * Cria ou salva um parceiro (RF47, RN57, E64).
 * - `rascunho`: fica fora do site. Um agendado que volta a rascunho sai da agenda.
 * - `publicar`: com “Começa em” no futuro, fica Agendado (a T06 acerta o estado na hora); sem ele
 *   ou com ele já passado, entra no site na hora. Editar um parceiro no site vale na hora.
 * No site, “Salvar rascunho” não vale: use “Arquivar”. O arquivado não se edita: restaure antes.
 */
export async function salvarParceiro(
  entrada: { id?: string; campos: CamposParceiro; modo: ModoDeSalvar },
  deps: DepsComFila,
): Promise<ResultadoSalvar> {
  exigir(deps.quem, "gerenciar", RECURSO);
  const agora = deps.agora ?? new Date();
  const conferencia = conferirCampos(entrada.campos, entrada.modo, await limitesDoParceiro(), agora);
  if (!conferencia.ok) throw new ErroParceiro(conferencia.mensagem, conferencia.campo);
  const dados = conferencia.dados;

  return banco().transaction(async (tx) => {
    const atual = entrada.id ? await travar(tx, entrada.id) : null;
    const situacaoAntes = atual ? situacaoDo(atual, agora) : "rascunho";
    if (situacaoAntes === "arquivado") {
      throw new ErroParceiro("Este parceiro está arquivado. Use “Restaurar como rascunho” para mudar.");
    }
    if (situacaoAntes === "no_site" && entrada.modo === "rascunho") {
      throw new ErroParceiro("Este parceiro está no site. Para tirar do site, use “Arquivar” no menu.");
    }

    await conferirCategoria(tx, dados.categoriaId);
    await conferirLogo(tx, dados.logoMidiaId);

    let estado: EstadoParceiro = "rascunho";
    let situacao: Situacao = "rascunho";
    if (entrada.modo === "publicar") {
      const futuro = comecaNoFuturo(dados.comecaEm, agora);
      estado = futuro ? "agendado" : "publicado";
      situacao = futuro ? "agendado" : "no_site";
    }

    const valores = {
      nome: dados.nome,
      descricao: dados.descricao,
      logoMidiaId: dados.logoMidiaId,
      categoriaId: dados.categoriaId,
      descontoPct: dados.descontoPct,
      descontoNaoDivulgado: dados.descontoNaoDivulgado,
      comoUsar: dados.comoUsar,
      publico: dados.publico,
      comecaEm: dados.comecaEm,
      venceEm: dados.venceEm,
      enderecoOuSite: dados.enderecoOuSite,
      estado,
      atualizadoPor: deps.quem.id,
      // No site pelo relógio, mesmo que a T06 ainda não tenha rodado: conta como já publicado (E07).
      // Se já estava no site pelo relógio, a data é a do começo (que já passou).
      ...(situacao === "no_site" || situacaoAntes === "no_site"
        ? marcarPublicado(atual, situacaoAntes === "no_site" ? (atual!.comecaEm ?? agora) : agora)
        : {}),
    };

    let id: string;
    if (!atual) {
      const [novo] = await tx
        .insert(parceiro)
        .values({ ...valores, criadoPor: deps.quem.id })
        .returning({ id: parceiro.id });
      id = novo!.id;
      await registrarAtividadeDoParceiro(tx, deps.quem, { id, nome: dados.nome }, "criar", { situacao });
    } else {
      id = atual.id;
      await tx.update(parceiro).set(valores).where(eq(parceiro.id, id));
      const mudou = mudancas(atual, dados);
      if (Object.keys(mudou).length > 0) await registrarAtividadeDoParceiro(tx, deps.quem, { id, nome: dados.nome }, "editar", mudou);
    }
    await gravarUsoDoLogo(tx, id, dados.logoMidiaId);

    const alvo = { id, nome: dados.nome };
    if (situacao === "no_site" && situacaoAntes !== "no_site") {
      await registrarAtividadeDoParceiro(tx, deps.quem, alvo, "publicar", { vence_em: iso(dados.venceEm) });
    } else if (situacao === "agendado" && situacaoAntes !== "agendado") {
      await registrarAtividadeDoParceiro(tx, deps.quem, alvo, "agendar", {
        comeca_em: iso(dados.comecaEm),
        ...(situacaoAntes === "no_site" ? { saiu_do_site: true } : {}),
      });
    } else if (situacao === "rascunho" && situacaoAntes === "agendado") {
      await registrarAtividadeDoParceiro(tx, deps.quem, alvo, "cancelar_agendamento", { comeca_em: iso(atual!.comecaEm) });
    }

    await agendarViradas(tx, deps.fila, id, estado, dados);
    return { id, situacao };
  });
}

/**
 * O que mudou, para a Atividade (só os campos alterados, com o nome da coluna). Percorre os campos
 * de `DadosParceiro`: um campo novo entra sozinho.
 */
function mudancas(atual: LinhaParceiro, novo: DadosParceiro): Record<string, unknown> {
  const saida: Record<string, unknown> = {};
  const comoTexto = (v: unknown) => (v instanceof Date ? v.toISOString() : v);
  for (const campo of Object.keys(novo) as (keyof DadosParceiro)[]) {
    const de = comoTexto(atual[campo]);
    const para = comoTexto(novo[campo]);
    if (de !== para) saida[campo.replace(/[A-Z]/g, (l) => `_${l.toLowerCase()}`)] = { de, para };
  }
  return saida;
}

// --- Ações do menu ----------------------------------------------------------------------------

/**
 * “Arquivar” (E07, E64): o agendado ou no site sai do site e vai para Arquivado. Vale a situação
 * pelo relógio: o vencido (mesmo com a T06 atrasada) não se arquiva à mão, porque quem o arquiva é
 * a T06, com a data do vencimento e o ator “sistema”.
 */
export async function arquivarParceiro(entrada: { id: string }, deps: Deps): Promise<void> {
  exigir(deps.quem, "gerenciar", RECURSO);
  const agora = deps.agora ?? new Date();
  await banco().transaction(async (tx) => {
    const atual = await travar(tx, entrada.id);
    const situacao = situacaoDo(atual, agora);
    if (situacao !== "agendado" && situacao !== "no_site") {
      throw new ErroParceiro(
        estaProgramado(atual.estado)
          ? "Este parceiro já venceu e saiu do site. Ele vai para Arquivados sozinho. Atualize a página."
          : "Só dá para arquivar o parceiro agendado ou no site. Atualize a página.",
      );
    }
    await tx
      .update(parceiro)
      .set({
        estado: "arquivado",
        arquivadoEm: agora,
        atualizadoPor: deps.quem.id,
        ...(situacao === "no_site" ? marcarPublicado(atual, atual.comecaEm ?? agora) : {}),
      })
      .where(eq(parceiro.id, atual.id));
    await registrarAtividadeDoParceiro(tx, deps.quem, atual, "arquivar", { situacao_antes: situacao });
  });
}

/**
 * “Restaurar como rascunho”: o arquivado (ou vencido) volta a rascunho, para mudar e publicar de novo.
 * Quem nunca foi ao site (o agendado arquivado antes de entrar) continua podendo ser excluído (E07).
 */
export async function restaurarParceiro(entrada: { id: string }, deps: Deps): Promise<void> {
  exigir(deps.quem, "gerenciar", RECURSO);
  const agora = deps.agora ?? new Date();
  await banco().transaction(async (tx) => {
    const atual = await travar(tx, entrada.id);
    if (situacaoDo(atual, agora) !== "arquivado") throw new ErroParceiro("Este parceiro não está arquivado. Atualize a página.");
    await tx
      .update(parceiro)
      // O vencido pelo relógio, com o estado ainda agendado ou publicado, esteve no site.
      .set({ estado: "rascunho", arquivadoEm: null, jaPublicado: atual.jaPublicado || estaProgramado(atual.estado), atualizadoPor: deps.quem.id })
      .where(eq(parceiro.id, atual.id));
    await registrarAtividadeDoParceiro(tx, deps.quem, atual, "restaurar");
  });
}

/** “Excluir”: só o rascunho que nunca foi ao site (E07). A confirmação é da tela. */
export async function excluirParceiro(entrada: { id: string }, deps: Deps): Promise<void> {
  exigir(deps.quem, "gerenciar", RECURSO);
  await banco().transaction(async (tx) => {
    const atual = await travar(tx, entrada.id);
    if (atual.estado !== "rascunho" || atual.jaPublicado) {
      throw new ErroParceiro("Só dá para excluir o rascunho que nunca foi ao site. Use “Arquivar”.");
    }
    await tx.delete(midiaUso).where(and(eq(midiaUso.donoTipo, "parceiro"), eq(midiaUso.donoId, atual.id)));
    await tx.delete(parceiro).where(eq(parceiro.id, atual.id));
    await registrarAtividadeDoParceiro(tx, deps.quem, atual, "excluir");
  });
}

// --- Leituras do painel -------------------------------------------------------------------------

export type ParceiroDoPainel = {
  id: string;
  nome: string;
  descricao: string | null;
  logoMidiaId: string | null;
  logoChave: string | null;
  logoAlt: string | null;
  logoNome: string | null;
  categoriaId: string | null;
  categoriaNome: string | null;
  descontoPct: number | null;
  descontoNaoDivulgado: boolean;
  comoUsar: string | null;
  publico: Publico;
  comecaEm: Date | null;
  venceEm: Date | null;
  enderecoOuSite: string | null;
  situacao: Situacao;
  jaPublicado: boolean;
};

/** Todos os parceiros, para a lista do painel (167:17772), em ordem de nome. */
export async function listarParceiros(deps: Deps): Promise<ParceiroDoPainel[]> {
  exigir(deps.quem, "ver", RECURSO);
  const agora = deps.agora ?? new Date();
  const linhas = await banco()
    .select({
      p: parceiro,
      logoChave: midia.chaveR2,
      logoAlt: midia.alt,
      logoNome: midia.nomeArquivo,
      categoriaNome: categoria.nome,
    })
    .from(parceiro)
    .leftJoin(midia, eq(midia.id, parceiro.logoMidiaId))
    .leftJoin(categoria, eq(categoria.id, parceiro.categoriaId))
    .orderBy(asc(sql`lower(${parceiro.nome})`), asc(parceiro.id));
  return linhas.map(({ p, ...l }) => ({
    id: p.id,
    nome: p.nome,
    descricao: p.descricao,
    logoMidiaId: p.logoMidiaId,
    logoChave: l.logoChave,
    logoAlt: l.logoAlt,
    logoNome: l.logoNome,
    categoriaId: p.categoriaId,
    categoriaNome: l.categoriaNome,
    descontoPct: p.descontoPct,
    descontoNaoDivulgado: p.descontoNaoDivulgado,
    comoUsar: p.comoUsar,
    publico: p.publico,
    comecaEm: p.comecaEm,
    venceEm: p.venceEm,
    enderecoOuSite: p.enderecoOuSite,
    situacao: situacaoDo(p, agora),
    jaPublicado: p.jaPublicado,
  }));
}

/** Filtra a lista do painel pela aba e pela categoria (vazia = todas). */
export function filtrarParceiros<T extends { situacao: Situacao; categoriaId: string | null }>(itens: T[], aba: Aba, categoriaId: string | null): T[] {
  return itens.filter((p) => (aba === "todos" || p.situacao === aba) && (!categoriaId || p.categoriaId === categoriaId));
}

/** Quantos parceiros há em cada aba, já com o filtro de categoria. */
export function contarPorAba<T extends { situacao: Situacao; categoriaId: string | null }>(itens: T[], categoriaId: string | null): Record<Aba, number> {
  const daCategoria = filtrarParceiros(itens, "todos", categoriaId);
  const contar = (s: Situacao) => daCategoria.filter((p) => p.situacao === s).length;
  return {
    todos: daCategoria.length,
    no_site: contar("no_site"),
    agendado: contar("agendado"),
    rascunho: contar("rascunho"),
    arquivado: contar("arquivado"),
  };
}

export type ParceriaVencendo = { id: string; nome: string; venceEm: Date; dias: number };

/**
 * Alerta P5: parcerias no site que vencem em até `alerta.parceria_vence_dias` dias, da que vence
 * antes para a que vence depois. A mesma função serve à Visão geral e ao sino (#23).
 */
export async function parceriasVencendo(deps: Deps): Promise<ParceriaVencendo[]> {
  exigir(deps.quem, "ver", RECURSO);
  return consultarParceriasVencendo(deps.agora ?? new Date());
}

/** A consulta do alerta P5, sem conferir quem pede: o T07 (sem pessoa) e quem já conferiu. */
export async function consultarParceriasVencendo(agora: Date): Promise<ParceriaVencendo[]> {
  const limite = await lerParametro("alerta.parceria_vence_dias");
  const linhas = await banco()
    .select({ id: parceiro.id, nome: parceiro.nome, estado: parceiro.estado, comecaEm: parceiro.comecaEm, venceEm: parceiro.venceEm })
    .from(parceiro)
    .where(and(isNotNull(parceiro.venceEm), inArray(parceiro.estado, [...ESTADOS_PROGRAMADOS])))
    .orderBy(asc(parceiro.venceEm), asc(parceiro.id));
  return linhas
    .filter((p) => venceEmBreve(p, agora, limite))
    .map((p) => ({ id: p.id, nome: p.nome, venceEm: p.venceEm!, dias: diasParaVencer(p.venceEm!, agora) }));
}

/** Categorias que o formulário oferece: as com o escopo Benefícios (P1), na ordem do ADM. */
export async function categoriasDeBeneficios(deps: Deps): Promise<{ id: string; nome: string }[]> {
  exigir(deps.quem, "ver", RECURSO);
  return banco()
    .select({ id: categoria.id, nome: categoria.nome })
    .from(categoria)
    .where(filtroCategoriaDeBeneficios())
    .orderBy(asc(categoria.ordem), asc(categoria.nome));
}
