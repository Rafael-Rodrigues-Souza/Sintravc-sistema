/**
 * “Precisa de atenção” da Visão geral (RN44, P5, E74). A lista é calculada na hora: o item some
 * assim que alguém corrige. O T07 (`avisar.ts`) usa as mesmas situações para o sino.
 */
import { and, asc, count, eq, gte, lt, sql } from "drizzle-orm";

import { editorDo } from "@/lib/conteudos/editor";
import { podeNoConteudo, rotuloDoConteudo, type TipoDeConteudo } from "@/lib/conteudos/tipo-do-conteudo";
import { bahiaEmCampos, bahiaParaUtc, diaEmNumeros, diferencaEmDias, horaNaBahia, somarDias } from "@/lib/datas";
import { banco } from "@/lib/db";
import { conteudo, conteudoVersao, midia } from "@/lib/db/schema";
import { semAlt } from "@/lib/midia/listar";
import { lerParametro } from "@/lib/parametros";
import { parceriasVencendo, type ParceriaVencendo } from "@/lib/parceiros/parceiros";
import { textoDoPrazo, validoAteEmTexto } from "@/lib/parceiros/regras";
import { exigir, pode, type QuemDaEquipe } from "@/lib/permissoes";
import { contagem } from "@/lib/textos";

import { regraDoRascunhoParado } from "./rascunho-parado";

export type DocumentoVencendo = { id: string; tipo: TipoDeConteudo; titulo: string; vigenciaFim: string; dias: number };
export type Agendado = { id: string; tipo: TipoDeConteudo; titulo: string; agendadoPara: Date };
export type RascunhoParado = { id: string; tipo: TipoDeConteudo; titulo: string; autorId: string; atualizadoEm: Date };

/** O que pede atenção hoje, sem conferir quem vê (cada uso filtra pelo pode()). */
export type Situacoes = {
  documentos: DocumentoVencendo[];
  agendadosHoje: Agendado[];
  rascunhos: RascunhoParado[];
  imagensSemAlt: number;
  parceiros: ParceriaVencendo[];
  /** `alerta.rascunho_parado_dias`, para os textos. */
  diasParado: number;
};

export type Tarefa = {
  /** Única na lista (a key da tela). */
  chave: string;
  tipo: "vigencia" | "agendado_hoje" | "rascunhos_parados" | "imagens_sem_alt" | "parceiro_vencendo";
  titulo: string;
  texto: string;
  acao: "Revisar" | "Conferir" | "Abrir" | "Corrigir";
  link: string;
};

const MIDIA_SEM_ALT = "/painel/midia?filtro=sem_alt";
const parceiroNoPainel = (id: string) => `/painel/beneficios?parceiro=${id}`;

/** A vigência da versão no ar (o que o site mostra), não a da cópia de trabalho (E42, E46). */
const dados = sql`${conteudoVersao.snapshot} -> 'dados'`;

/**
 * As parcerias são lidas em nome de quem pode cuidar delas (`leitor`, pelo pode()); sem essa pessoa, a
 * lista vem vazia.
 */
export async function levantarSituacoes(agora: Date, leitor: QuemDaEquipe | null): Promise<Situacoes> {
  const [diasVigencia, { dias: diasParado, parado }] = await Promise.all([lerParametro("alerta.vigencia_documento_dias"), regraDoRascunhoParado(agora)]);
  const hoje = bahiaEmCampos(agora).data;
  const limiteVigencia = somarDias(hoje, diasVigencia);
  const inicioDeHoje = bahiaParaUtc(hoje, "00:00")!;
  const inicioDeAmanha = bahiaParaUtc(somarDias(hoje, 1), "00:00")!;

  const vigenciaFim = sql<string>`${dados} ->> 'vigenciaFim'`;
  const [documentos, agendadosHoje, rascunhos, [imagens], parceiros] = await Promise.all([
    banco()
      .select({ id: conteudo.id, tipo: conteudo.tipo, titulo: conteudo.titulo, vigenciaFim })
      .from(conteudo)
      .innerJoin(conteudoVersao, and(eq(conteudoVersao.conteudoId, conteudo.id), eq(conteudoVersao.versao, conteudo.versao)))
      .where(
        and(
          eq(conteudo.estado, "publicado"),
          sql`${conteudo.tipo} in ('edital', 'acordo')`,
          // No edital, a vigência só vale com o interruptor ligado (E46).
          sql`(${conteudo.tipo} = 'acordo' or (${dados} ->> 'temVigencia')::boolean)`,
          sql`${vigenciaFim} <> ''`,
          sql`${vigenciaFim} between ${hoje} and ${limiteVigencia}`,
        ),
      )
      .orderBy(asc(vigenciaFim), asc(conteudo.id)),
    banco()
      .select({ id: conteudo.id, tipo: conteudo.tipo, titulo: conteudo.titulo, agendadoPara: conteudo.agendadoPara })
      .from(conteudo)
      .where(and(eq(conteudo.estado, "agendado"), gte(conteudo.agendadoPara, inicioDeHoje), lt(conteudo.agendadoPara, inicioDeAmanha)))
      .orderBy(asc(conteudo.agendadoPara), asc(conteudo.id)),
    banco()
      .select({ id: conteudo.id, tipo: conteudo.tipo, titulo: conteudo.titulo, autorId: conteudo.autorId, atualizadoEm: conteudo.atualizadoEm })
      .from(conteudo)
      .where(parado)
      .orderBy(asc(conteudo.atualizadoEm), asc(conteudo.id)),
    banco().select({ total: count() }).from(midia).where(semAlt),
    leitor && podeCuidarDasParcerias(leitor) ? parceriasVencendo({ quem: leitor, agora }) : [],
  ]);

  return {
    documentos: documentos.map((d) => ({ ...d, dias: diferencaEmDias(hoje, d.vigenciaFim) })),
    agendadosHoje: agendadosHoje.map((a) => ({ ...a, agendadoPara: a.agendadoPara! })),
    rascunhos,
    imagensSemAlt: imagens?.total ?? 0,
    parceiros,
    diasParado,
  };
}

/** A lista da Visão geral: só as tarefas que o perfil da pessoa pode corrigir (lista de permitidas). */
export async function tarefasDeAtencao(deps: { quem: QuemDaEquipe; agora?: Date }): Promise<Tarefa[]> {
  exigir(deps.quem, "ver", { tipo: "visao_geral" });
  return tarefasPara(deps.quem, await levantarSituacoes(deps.agora ?? new Date(), deps.quem));
}

/** Gerenciar parceiros é o que corrige a parceria vencendo (e o que permite lê-las aqui). */
export const podeCuidarDasParcerias = (quem: QuemDaEquipe) => pode(quem, "gerenciar", { tipo: "beneficio" });

/**
 * Puro: só o que a pessoa pode corrigir (lista de permitidas). A mesma regra da tela e do aviso das
 * 07h (E74); o aviso ainda restringe o rascunho ao autor.
 */
export function situacoesQuePodeCorrigir(quem: QuemDaEquipe, s: Situacoes): Situacoes {
  const podeEditar = (c: { tipo: TipoDeConteudo }) => podeNoConteudo(quem, "editar", { tipo: c.tipo, autorId: "", jaPublicado: true });
  return {
    ...s,
    documentos: s.documentos.filter(podeEditar),
    agendadosHoje: s.agendadosHoje.filter(podeEditar),
    rascunhos: s.rascunhos.filter((r) => podeNoConteudo(quem, "editar", { tipo: r.tipo, autorId: r.autorId, jaPublicado: false })),
    imagensSemAlt: pode(quem, "editar_alt", { tipo: "midia" }) ? s.imagensSemAlt : 0,
    parceiros: podeCuidarDasParcerias(quem) ? s.parceiros : [],
  };
}

/** Puro: as situações que a pessoa pode corrigir, como tarefas da tela. */
export function tarefasPara(quem: QuemDaEquipe, todas: Situacoes): Tarefa[] {
  const tarefas: Tarefa[] = [];
  const s = situacoesQuePodeCorrigir(quem, todas);

  for (const d of s.documentos) {
    tarefas.push({
      chave: `vigencia:${d.id}`,
      tipo: "vigencia",
      titulo: `${rotuloDoConteudo(d.tipo, d.titulo)} ${textoDaVigencia(d.dias)}`,
      texto: `Vigência até ${diaEmNumeros(d.vigenciaFim)}. Atualize o documento ou arquive-o.`,
      acao: "Revisar",
      link: editorDo(d.tipo, d.id),
    });
  }
  for (const a of s.agendadosHoje) {
    tarefas.push({
      chave: `agendado:${a.id}`,
      tipo: "agendado_hoje",
      titulo: `Publicação agendada para hoje às ${horaNaBahia(a.agendadoPara)}`,
      texto: `“${rotuloDoConteudo(a.tipo, a.titulo)}”`,
      acao: "Conferir",
      link: editorDo(a.tipo, a.id),
    });
  }
  const { rascunhos } = s;
  if (rascunhos.length > 0) {
    const um = rascunhos.length === 1;
    tarefas.push({
      chave: "rascunhos",
      tipo: "rascunhos_parados",
      titulo: `${contagem(rascunhos.length, "rascunho parado", "rascunhos parados")} há mais de ${s.diasParado} dias`,
      texto: listaDeTitulos(rascunhos.map((r) => rotuloDoConteudo(r.tipo, r.titulo))),
      acao: "Abrir",
      link: um ? editorDo(rascunhos[0]!.tipo, rascunhos[0]!.id) : "/painel/conteudos?estado=rascunho",
    });
  }
  if (s.imagensSemAlt > 0) {
    tarefas.push({
      chave: "imagens",
      tipo: "imagens_sem_alt",
      titulo: `${contagem(s.imagensSemAlt, "imagem", "imagens")} sem texto alternativo`,
      texto: "Imagens sem descrição prejudicam a acessibilidade do site.",
      acao: "Corrigir",
      link: MIDIA_SEM_ALT,
    });
  }
  for (const p of s.parceiros) {
    tarefas.push({
      chave: `parceiro:${p.id}`,
      tipo: "parceiro_vencendo",
      titulo: `Parceria “${p.nome}” ${textoDoPrazo(p.dias)}`,
      texto: `Válida até ${validoAteEmTexto(p.venceEm)}. Renove o período ou deixe sair do site.`,
      acao: "Revisar",
      link: parceiroNoPainel(p.id),
    });
  }
  return tarefas;
}

/** “encerra a vigência hoje”, “… amanhã”, “… em 2 dias”. */
export function textoDaVigencia(dias: number): string {
  if (dias <= 0) return "encerra a vigência hoje";
  if (dias === 1) return "encerra a vigência amanhã";
  return `encerra a vigência em ${dias} dias`;
}

/** “A”, “A” e “B”, “A”, “B” e mais 3. */
function listaDeTitulos(titulos: string[]): string {
  const entre = titulos.slice(0, 2).map((t) => `“${t}”`);
  if (titulos.length <= 2) return entre.join(" e ");
  return `${entre.join(", ")} e mais ${titulos.length - 2}`;
}

export { MIDIA_SEM_ALT, parceiroNoPainel };
