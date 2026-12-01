import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";

import { registrarAtividade } from "@/lib/atividade";
import { banco, type Transacao } from "@/lib/db";
import { pessoaEquipe, servico, servicoHorario, servicoResponsavel } from "@/lib/db/schema";
import { exigir, pode, type QuemDaEquipe } from "@/lib/permissoes";

import {
  CAMPOS_DO_CADASTRO,
  CAMPOS_DO_SITE,
  conferirCampos,
  ErroServico,
  normalizarHora,
  ordenarFaixas,
  servicoNaoEncontrado,
  type CamposServico,
  type DadosServico,
  type Faixa,
  type IconeDeServico,
} from "./regras";

export type Deps = { quem: QuemDaEquipe };

type LinhaServico = typeof servico.$inferSelect;

/** O serviço com as faixas e os responsáveis, como se compara e se mostra. */
type ServicoCompleto = LinhaServico & { horarios: Faixa[]; responsaveisIds: string[] };

// --- Peças internas -------------------------------------------------------------------------

const faixaDoBanco = (l: { diaSemana: number; inicio: string; fim: string }): Faixa => ({
  diaSemana: l.diaSemana,
  inicio: normalizarHora(l.inicio) ?? l.inicio,
  fim: normalizarHora(l.fim) ?? l.fim,
});

/** Trava a linha do serviço (as faixas e os responsáveis mudam junto, na mesma transação). */
async function travar(tx: Transacao, id: string): Promise<ServicoCompleto> {
  const [atual] = await tx.select().from(servico).where(eq(servico.id, id)).for("update");
  if (!atual) throw servicoNaoEncontrado();
  const [horarios, responsaveis] = await Promise.all([
    tx.select().from(servicoHorario).where(eq(servicoHorario.servicoId, id)),
    tx.select({ id: servicoResponsavel.pessoaId }).from(servicoResponsavel).where(eq(servicoResponsavel.servicoId, id)),
  ]);
  return { ...atual, horarios: ordenarFaixas(horarios.map(faixaDoBanco)), responsaveisIds: responsaveis.map((r) => r.id).sort() };
}

/** Responsável só com o perfil Atendimento e não desativado (RN19). */
async function conferirResponsaveis(tx: Transacao, ids: string[]) {
  if (ids.length === 0) return;
  const achados = await tx
    .select({ id: pessoaEquipe.id })
    .from(pessoaEquipe)
    .where(and(inArray(pessoaEquipe.id, ids), eq(pessoaEquipe.perfil, "ATD"), ne(pessoaEquipe.situacao, "desativada")));
  if (achados.length !== ids.length) {
    throw new ErroServico("Escolha os responsáveis na lista: só pessoas com o perfil Atendimento.", "responsaveisIds");
  }
}

const textoDoCampo = (campo: keyof DadosServico, valor: unknown): unknown => {
  if (campo === "horarios") return (valor as Faixa[]).map((f) => `${f.diaSemana} ${f.inicio}-${f.fim}`);
  return valor;
};

const igual = (campo: keyof DadosServico, a: unknown, b: unknown) =>
  JSON.stringify(textoDoCampo(campo, a)) === JSON.stringify(textoDoCampo(campo, b));

/** O que mudou, para a Atividade e para conferir a permissão: só os campos alterados, em snake_case. */
function mudancas(atual: ServicoCompleto, novo: DadosServico): Partial<Record<keyof DadosServico, { de: unknown; para: unknown }>> {
  const saida: Partial<Record<keyof DadosServico, { de: unknown; para: unknown }>> = {};
  for (const campo of Object.keys(novo) as (keyof DadosServico)[]) {
    if (!igual(campo, atual[campo], novo[campo])) saida[campo] = { de: textoDoCampo(campo, atual[campo]), para: textoDoCampo(campo, novo[campo]) };
  }
  return saida;
}

const emSnake = (campo: string) => campo.replace(/[A-Z]/g, (l) => `_${l.toLowerCase()}`);

/**
 * Confere a permissão de cada grupo de campo alterado (matriz `servico`, RN19, RN37). Alterar
 * qualquer coisa exige, no mínimo, poder alterar o funcionamento (duração, horários e local): quem
 * só consulta (o ADM Atendimento, o ATD em serviço de outro) é recusado sempre, mesmo sem mudança.
 */
function exigirParaAsMudancas(quem: QuemDaEquipe, recurso: { tipo: "servico"; responsaveisIds: string[] }, campos: (keyof DadosServico)[]) {
  const mexe = (grupo: readonly (keyof DadosServico)[]) => campos.some((c) => grupo.includes(c as never));
  exigir(quem, "alterar_funcionamento", recurso);
  if (mexe(CAMPOS_DO_CADASTRO)) exigir(quem, "alterar_cadastro", recurso);
  if (mexe(CAMPOS_DO_SITE)) exigir(quem, "abrir_no_site", recurso);
}

/** As colunas da tabela `servico` (as faixas e os responsáveis ficam nas tabelas deles). */
function colunasDe(d: DadosServico) {
  return {
    nome: d.nome,
    descricao: d.descricao,
    icone: d.icone,
    duracaoMin: d.duracaoMin,
    capacidade: d.capacidade,
    limiteMensal: d.limiteMensal,
    local: d.local,
    abertoNoSite: d.abertoNoSite,
    indisponivel: d.indisponivel,
  };
}

async function gravarFaixasEResponsaveis(tx: Transacao, id: string, dados: DadosServico, mudou: { horarios: boolean; responsaveis: boolean }) {
  if (mudou.horarios) {
    await tx.delete(servicoHorario).where(eq(servicoHorario.servicoId, id));
    if (dados.horarios.length) await tx.insert(servicoHorario).values(dados.horarios.map((f) => ({ servicoId: id, ...f })));
  }
  if (mudou.responsaveis) {
    await tx.delete(servicoResponsavel).where(eq(servicoResponsavel.servicoId, id));
    if (dados.responsaveisIds.length) {
      await tx.insert(servicoResponsavel).values(dados.responsaveisIds.map((pessoaId) => ({ servicoId: id, pessoaId })));
    }
  }
}

async function registrar(tx: Transacao, quem: QuemDaEquipe, alvo: { id: string; nome: string }, acao: string, detalhe: Record<string, unknown>) {
  await registrarAtividade(tx, {
    ator: { tipo: "pessoa", id: quem.id },
    acao: `servico.${acao}`,
    area: "servicos",
    alvo: { tipo: "servico", id: alvo.id, rotulo: alvo.nome },
    detalhe,
  });
}

// --- Salvar ---------------------------------------------------------------------------------

/**
 * Cria ou altera um serviço (RF61, RF62, E66).
 * - Criar: só o ADM (RN19).
 * - Alterar: o servidor compara com o que está gravado e confere a permissão de cada campo mudado.
 *   O ATD responsável muda só duração, horários e local; um campo travado recusa o pedido inteiro,
 *   sem gravar nem registrar Atividade. As mudanças valem na hora (R15 fica para a Fase 2).
 */
export async function salvarServico(entrada: { id?: string; campos: CamposServico }, deps: Deps): Promise<{ id: string }> {
  if (!entrada.id) exigir(deps.quem, "criar", { tipo: "servico", responsaveisIds: [] });
  else exigir(deps.quem, "ver", { tipo: "servico", responsaveisIds: [] });
  const conferencia = conferirCampos(entrada.campos);
  if (!conferencia.ok) throw new ErroServico(conferencia.mensagem, conferencia.campo);
  const dados = conferencia.dados;

  return banco().transaction(async (tx) => {
    if (!entrada.id) {
      await conferirResponsaveis(tx, dados.responsaveisIds);
      const [novo] = await tx
        .insert(servico)
        .values({ ...colunasDe(dados), criadoPor: deps.quem.id, atualizadoPor: deps.quem.id })
        .returning({ id: servico.id });
      const id = novo!.id;
      await gravarFaixasEResponsaveis(tx, id, dados, { horarios: true, responsaveis: true });
      await registrar(tx, deps.quem, { id, nome: dados.nome }, "criar", {
        aparece_no_site: dados.abertoNoSite,
        indisponivel: dados.indisponivel,
        horarios: textoDoCampo("horarios", dados.horarios),
        responsaveis_ids: dados.responsaveisIds,
      });
      return { id };
    }

    const atual = await travar(tx, entrada.id);
    const mudou = mudancas(atual, dados);
    const campos = Object.keys(mudou) as (keyof DadosServico)[];
    exigirParaAsMudancas(deps.quem, { tipo: "servico", responsaveisIds: atual.responsaveisIds }, campos);
    if (campos.length === 0) return { id: atual.id };

    if (mudou.responsaveisIds) await conferirResponsaveis(tx, dados.responsaveisIds);
    await tx.update(servico).set({ ...colunasDe(dados), atualizadoPor: deps.quem.id }).where(eq(servico.id, atual.id));
    await gravarFaixasEResponsaveis(tx, atual.id, dados, { horarios: !!mudou.horarios, responsaveis: !!mudou.responsaveisIds });
    const detalhe = Object.fromEntries(Object.entries(mudou).map(([campo, v]) => [emSnake(campo === "abertoNoSite" ? "apareceNoSite" : campo), v]));
    await registrar(tx, deps.quem, { id: atual.id, nome: dados.nome }, "editar", detalhe);
    return { id: atual.id };
  });
}

// --- Leituras do painel -------------------------------------------------------------------------

export type ResponsavelDoServico = { id: string; nome: string };

export type ServicoDoPainel = {
  id: string;
  nome: string;
  descricao: string | null;
  icone: IconeDeServico;
  duracaoMin: number;
  capacidade: number;
  limiteMensal: number | null;
  local: string | null;
  abertoNoSite: boolean;
  indisponivel: boolean;
  horarios: Faixa[];
  responsaveis: ResponsavelDoServico[];
  /** O que `quem` pode mudar neste serviço (a tela trava o resto; o servidor confere de novo). */
  pode: { funcionamento: boolean; cadastro: boolean; site: boolean };
};

/** Os horários e responsáveis de vários serviços, numa consulta cada. */
async function detalhesDe(ids: string[]) {
  if (ids.length === 0) return { horarios: new Map<string, Faixa[]>(), responsaveis: new Map<string, ResponsavelDoServico[]>() };
  const [faixas, pessoas] = await Promise.all([
    banco().select().from(servicoHorario).where(inArray(servicoHorario.servicoId, ids)),
    banco()
      .select({ servicoId: servicoResponsavel.servicoId, id: pessoaEquipe.id, nome: pessoaEquipe.nome })
      .from(servicoResponsavel)
      .innerJoin(pessoaEquipe, eq(pessoaEquipe.id, servicoResponsavel.pessoaId))
      .where(inArray(servicoResponsavel.servicoId, ids))
      .orderBy(asc(sql`lower(${pessoaEquipe.nome})`), asc(pessoaEquipe.id)),
  ]);
  const horarios = new Map<string, Faixa[]>();
  for (const f of faixas) horarios.set(f.servicoId, [...(horarios.get(f.servicoId) ?? []), faixaDoBanco(f)]);
  for (const [id, lista] of horarios) horarios.set(id, ordenarFaixas(lista));
  const responsaveis = new Map<string, ResponsavelDoServico[]>();
  for (const p of pessoas) responsaveis.set(p.servicoId, [...(responsaveis.get(p.servicoId) ?? []), { id: p.id, nome: p.nome }]);
  return { horarios, responsaveis };
}

/** Todos os serviços, para a lista do painel, em ordem de nome (E66). */
export async function listarServicos(deps: Deps): Promise<ServicoDoPainel[]> {
  exigir(deps.quem, "ver", { tipo: "servico", responsaveisIds: [] });
  const linhas = await banco().select().from(servico).orderBy(asc(sql`lower(${servico.nome})`), asc(servico.id));
  const { horarios, responsaveis } = await detalhesDe(linhas.map((l) => l.id));
  return linhas.map((l) => {
    const pessoas = responsaveis.get(l.id) ?? [];
    const recurso = { tipo: "servico" as const, responsaveisIds: pessoas.map((p) => p.id) };
    return {
      id: l.id,
      nome: l.nome,
      descricao: l.descricao,
      icone: l.icone as IconeDeServico,
      duracaoMin: l.duracaoMin,
      capacidade: l.capacidade,
      limiteMensal: l.limiteMensal,
      local: l.local,
      abertoNoSite: l.abertoNoSite,
      indisponivel: l.indisponivel,
      horarios: horarios.get(l.id) ?? [],
      responsaveis: pessoas,
      pode: {
        funcionamento: pode(deps.quem, "alterar_funcionamento", recurso),
        cadastro: pode(deps.quem, "alterar_cadastro", recurso),
        site: pode(deps.quem, "abrir_no_site", recurso),
      },
    };
  });
}

/** As pessoas que podem ser responsáveis (perfil Atendimento, não desativadas), por nome. */
export async function responsaveisPossiveis(deps: Deps): Promise<ResponsavelDoServico[]> {
  exigir(deps.quem, "ver", { tipo: "servico", responsaveisIds: [] });
  return banco()
    .select({ id: pessoaEquipe.id, nome: pessoaEquipe.nome })
    .from(pessoaEquipe)
    .where(and(eq(pessoaEquipe.perfil, "ATD"), ne(pessoaEquipe.situacao, "desativada")))
    .orderBy(asc(sql`lower(${pessoaEquipe.nome})`), asc(pessoaEquipe.id));
}
