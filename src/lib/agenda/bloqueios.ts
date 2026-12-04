import { and, asc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";

import { registrarAtividade } from "@/lib/atividade";
import { banco, type Banco, type Transacao } from "@/lib/db";
import { agendamento, bloqueio, bloqueioServico, pessoaAtendida, pessoaEquipe, servico, servicoResponsavel } from "@/lib/db/schema";
import { bahiaParaUtc, somarDias } from "@/lib/datas";
import { exigir, pode, type QuemDaEquipe } from "@/lib/permissoes";

import { chaveDoBloqueio, ErroAgenda, motivoLimpo, travar, type Deps } from "./agendar";
import { contatoDaPessoa, detalheDoAtendimento, responsaveisPorServico, rotuloDoAtendimento, type ContatoDaPessoa } from "./atendimento";
import { agoraDe } from "./contagens";
import { mensagemParaPessoa } from "./mensagem";
import { bloqueioCobre, hojeNaBahia, type PeriodoBloqueado } from "./regras";

/** Até quantos dias um bloqueio pode cobrir (proteção contra um período digitado errado). */
export const BLOQUEIO_DIAS_MAXIMO = 366;

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** O pedido não tem serviço, período ou faixa válidos. */
export const PEDIDO_DE_BLOQUEIO_INVALIDO = "Escolha os serviços, o período e, se não for o dia inteiro, o horário.";

export const esquemaBloqueio = z.object({
  servicoIds: z.array(z.uuid()).min(1).max(100),
  de: dia,
  ate: dia,
  diaInteiro: z.boolean(),
  faixaInicio: hora.optional(),
  faixaFim: hora.optional(),
  motivo: z.string().max(2000),
});

export type PedidoBloqueio = z.input<typeof esquemaBloqueio>;

/** Um atendimento que o bloqueio cancela (ou cancelou), com o que a recepção precisa para avisar (E68). */
export type AfetadoPeloBloqueio = { id: string; pessoa: string; servico: string; inicio: string; mensagem: string; contato: ContatoDaPessoa | null };

type Periodo = PeriodoBloqueado & { servicoIds: string[]; motivo: string };

/** Confere o pedido (sem o motivo, que só a confirmação exige). */
function periodoDo(entrada: PedidoBloqueio, agora: Date): Periodo {
  const lido = esquemaBloqueio.safeParse(entrada);
  if (!lido.success) throw new ErroAgenda("dados", PEDIDO_DE_BLOQUEIO_INVALIDO);
  const p = lido.data;
  if (p.ate < p.de) throw new ErroAgenda("dados", "O fim do período não pode vir antes do início.");
  if (p.ate < hojeNaBahia(agora)) throw new ErroAgenda("dados", "O período já passou. Escolha datas a partir de hoje.");
  if (p.ate > somarDias(p.de, BLOQUEIO_DIAS_MAXIMO - 1)) throw new ErroAgenda("dados", `O período pode ter até ${BLOQUEIO_DIAS_MAXIMO} dias.`);
  if (!p.diaInteiro && (!p.faixaInicio || !p.faixaFim || p.faixaFim <= p.faixaInicio)) {
    throw new ErroAgenda("dados", "Escolha o horário de início e de fim, com o fim depois do início.");
  }
  return {
    servicoIds: [...new Set(p.servicoIds)].sort(),
    de: p.de,
    ate: p.ate,
    diaInteiro: p.diaInteiro,
    faixaInicio: p.diaInteiro ? null : p.faixaInicio!,
    faixaFim: p.diaInteiro ? null : p.faixaFim!,
    motivo: p.motivo,
  };
}

/** Os serviços do bloqueio, com os responsáveis; recusa serviço que não existe e confere a permissão em cada um. */
async function servicosParaBloquear(db: Banco | Transacao, servicoIds: string[], quem: QuemDaEquipe) {
  const [linhas, responsaveis] = await Promise.all([
    db.select({ id: servico.id, nome: servico.nome }).from(servico).where(inArray(servico.id, servicoIds)),
    db.select().from(servicoResponsavel).where(inArray(servicoResponsavel.servicoId, servicoIds)),
  ]);
  if (linhas.length !== servicoIds.length) throw new ErroAgenda("servico", "Um dos serviços não existe mais. Atualize a página.");
  const responsaveisDo = responsaveisPorServico(responsaveis);
  for (const s of linhas) exigir(quem, "bloquear_horario", { tipo: "servico", responsaveisIds: responsaveisDo(s.id) });
  return linhas;
}

/**
 * Os atendimentos que o bloqueio cancela (RN35, E68): confirmados dos serviços, no período e na faixa, que ainda
 * não começaram (os que já começaram seguem a presença). A prévia e o bloqueio usam esta mesma função.
 */
async function afetadosPeloBloqueio(db: Banco | Transacao, periodo: Periodo, agora: Date): Promise<AfetadoPeloBloqueio[]> {
  const deUtc = bahiaParaUtc(periodo.de, "00:00")!;
  const ateUtc = bahiaParaUtc(somarDias(periodo.ate, 1), "00:00")!;
  const linhas = await db
    .select({ id: agendamento.id, inicio: agendamento.inicio, fim: agendamento.fim, pessoaId: pessoaAtendida.id, pessoa: pessoaAtendida.nome, servico: servico.nome })
    .from(agendamento)
    .innerJoin(pessoaAtendida, eq(pessoaAtendida.id, agendamento.pessoaAtendidaId))
    .innerJoin(servico, eq(servico.id, agendamento.servicoId))
    .where(
      and(
        inArray(agendamento.servicoId, periodo.servicoIds),
        eq(agendamento.estado, "confirmado"),
        gte(agendamento.inicio, deUtc > agora ? deUtc : agora),
        lt(agendamento.inicio, ateUtc),
      ),
    )
    .orderBy(asc(agendamento.inicio), asc(agendamento.id));
  const cobertos = linhas.filter((l) => bloqueioCobre(periodo, l));
  return Promise.all(
    cobertos.map(async (l) => ({
      id: l.id,
      pessoa: l.pessoa,
      servico: l.servico,
      inicio: l.inicio.toISOString(),
      mensagem: mensagemParaPessoa({ pessoa: l.pessoa, servico: l.servico, inicio: l.inicio, motivo: periodo.motivo }),
      contato: await contatoDaPessoa(db, l.pessoaId),
    })),
  );
}

/** A prévia do bloqueio (E68): quais atendimentos serão cancelados, antes de confirmar. */
export async function previaDoBloqueio(entrada: PedidoBloqueio, deps: Deps): Promise<{ afetados: AfetadoPeloBloqueio[] }> {
  const agora = agoraDe(deps);
  const periodo = periodoDo(entrada, agora);
  await servicosParaBloquear(banco(), periodo.servicoIds, deps.quem);
  return { afetados: await afetadosPeloBloqueio(banco(), periodo, agora) };
}

/**
 * Bloqueia o horário (RN35, E68) e, na mesma transação, cancela os atendimentos da prévia com o motivo do
 * bloqueio. Trava cada serviço (exclusivo, em ordem de id): `agendar` e `remarcar` pegam o mesmo lock
 * compartilhado, então nenhum atendimento entra no período enquanto o bloqueio é gravado.
 */
export async function bloquearHorario(entrada: PedidoBloqueio, deps: Deps): Promise<{ id: string; cancelados: AfetadoPeloBloqueio[] }> {
  const agora = agoraDe(deps);
  const periodo = periodoDo(entrada, agora);
  const motivo = motivoLimpo(periodo.motivo, "Escreva o motivo do bloqueio");
  periodo.motivo = motivo;

  return banco().transaction(async (tx) => {
    for (const id of periodo.servicoIds) await travar(tx, chaveDoBloqueio(id));
    const servicos = await servicosParaBloquear(tx, periodo.servicoIds, deps.quem);

    const [novo] = await tx
      .insert(bloqueio)
      .values({ de: periodo.de, ate: periodo.ate, diaInteiro: periodo.diaInteiro, faixaInicio: periodo.faixaInicio, faixaFim: periodo.faixaFim, motivo, criadoPor: deps.quem.id })
      .returning({ id: bloqueio.id });
    await tx.insert(bloqueioServico).values(periodo.servicoIds.map((servicoId) => ({ bloqueioId: novo!.id, servicoId })));

    const cancelados: AfetadoPeloBloqueio[] = [];
    for (const afetado of await afetadosPeloBloqueio(tx, periodo, agora)) {
      // Quem cancelou ou registrou a presença enquanto isso vence: só cancela o que ainda está confirmado.
      const [linha] = await tx
        .update(agendamento)
        .set({
          estado: "cancelado",
          canceladoPorTipo: "bloqueio",
          canceladoPor: deps.quem.id,
          canceladoEm: agora,
          motivoCancelamento: motivo,
          mensagemPessoa: afetado.mensagem,
          bloqueioId: novo!.id,
        })
        .where(and(eq(agendamento.id, afetado.id), eq(agendamento.estado, "confirmado")))
        .returning({ id: agendamento.id, servicoId: agendamento.servicoId, pessoaId: agendamento.pessoaAtendidaId });
      if (!linha) continue;
      cancelados.push(afetado);
      const atendimento = {
        pessoa: { id: linha.pessoaId, nome: afetado.pessoa },
        servico: { id: linha.servicoId, nome: afetado.servico },
        linha: { inicio: new Date(afetado.inicio) },
      };
      await registrarAtividade(tx, {
        ator: { tipo: "pessoa", id: deps.quem.id },
        acao: "agendamento.cancelar",
        area: "agenda",
        alvo: { tipo: "agendamento", id: afetado.id, rotulo: rotuloDoAtendimento(atendimento) },
        detalhe: { ...detalheDoAtendimento(atendimento), cancelado_por_tipo: "bloqueio", bloqueio_id: novo!.id },
        motivo,
      });
    }

    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: deps.quem.id },
      acao: "bloqueio.criar",
      area: "agenda",
      alvo: { tipo: "bloqueio", id: novo!.id, rotulo: `${motivo} · ${servicos.map((s) => s.nome).join(", ")}` },
      detalhe: {
        servicos: servicos.map((s) => ({ id: s.id, nome: s.nome })),
        de: periodo.de,
        ate: periodo.ate,
        dia_inteiro: periodo.diaInteiro,
        ...(periodo.diaInteiro ? {} : { faixa_inicio: periodo.faixaInicio, faixa_fim: periodo.faixaFim }),
        cancelados: cancelados.map((c) => c.id),
      },
      motivo,
    });
    return { id: novo!.id, cancelados };
  });
}

/** Os serviços de um bloqueio, com os nomes e os responsáveis. */
async function servicosDoBloqueio(db: Banco | Transacao, bloqueioIds: string[]) {
  if (bloqueioIds.length === 0) return [];
  const [ligacoes, responsaveis] = await Promise.all([
    db
      .select({ bloqueioId: bloqueioServico.bloqueioId, id: servico.id, nome: servico.nome })
      .from(bloqueioServico)
      .innerJoin(servico, eq(servico.id, bloqueioServico.servicoId))
      .where(inArray(bloqueioServico.bloqueioId, bloqueioIds))
      .orderBy(asc(servico.nome), asc(servico.id)),
    db
      .select({ servicoId: servicoResponsavel.servicoId, pessoaId: servicoResponsavel.pessoaId })
      .from(servicoResponsavel)
      .innerJoin(bloqueioServico, eq(bloqueioServico.servicoId, servicoResponsavel.servicoId))
      .where(inArray(bloqueioServico.bloqueioId, bloqueioIds)),
  ]);
  const responsaveisDo = responsaveisPorServico(responsaveis);
  return ligacoes.map((l) => ({ ...l, responsaveisIds: [...new Set(responsaveisDo(l.id))] }));
}

/** O fim real do bloqueio: o fim da faixa no último dia ou, no dia inteiro, a meia-noite seguinte (Bahia). */
function fimDoBloqueio(b: { ate: string; diaInteiro: boolean; faixaFim: string | null }): Date {
  return b.diaInteiro || !b.faixaFim ? bahiaParaUtc(somarDias(b.ate, 1), "00:00")! : bahiaParaUtc(b.ate, b.faixaFim.slice(0, 5))!;
}

/** Remove um bloqueio que ainda não terminou (E68): o horário volta a ficar livre; os cancelados não voltam. */
export async function removerBloqueio(entrada: { id: string }, deps: Deps): Promise<void> {
  const agora = agoraDe(deps);
  if (!z.uuid().safeParse(entrada.id).success) throw new ErroAgenda("dados", "Este bloqueio não existe mais. Atualize a página.");
  await banco().transaction(async (tx) => {
    const [linha] = await tx.select().from(bloqueio).where(eq(bloqueio.id, entrada.id)).for("update");
    if (!linha || linha.removidoEm) throw new ErroAgenda("estado", "Este bloqueio já foi removido. Atualize a página.");
    const servicos = await servicosDoBloqueio(tx, [linha.id]);
    for (const s of servicos) exigir(deps.quem, "bloquear_horario", { tipo: "servico", responsaveisIds: s.responsaveisIds });
    if (fimDoBloqueio(linha).getTime() <= agora.getTime()) throw new ErroAgenda("estado", "Este bloqueio já terminou e fica só no histórico.");

    await tx.update(bloqueio).set({ removidoEm: agora, removidoPor: deps.quem.id }).where(eq(bloqueio.id, linha.id));
    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: deps.quem.id },
      acao: "bloqueio.remover",
      area: "agenda",
      alvo: { tipo: "bloqueio", id: linha.id, rotulo: `${linha.motivo} · ${servicos.map((s) => s.nome).join(", ")}` },
      detalhe: { de: linha.de, ate: linha.ate, servicos: servicos.map((s) => ({ id: s.id, nome: s.nome })) },
    });
  });
}

export type BloqueioDaLista = {
  id: string;
  de: string;
  ate: string;
  diaInteiro: boolean;
  faixaInicio: string | null;
  faixaFim: string | null;
  motivo: string;
  servicos: string[];
  /** Quantos atendimentos este bloqueio cancelou. */
  cancelados: number;
  criadoPor: string;
  /** `quem` pode remover: o bloqueio ainda não terminou e `quem` tem `bloquear_horario` em todos os serviços dele. */
  podeRemover: boolean;
};

/**
 * Os bloqueios que valem, de hoje em diante (E68). Quem vê a agenda vê todos (a grade mostra os bloqueados de
 * todos os serviços, RN56); remover só quem bloqueia em todos os serviços do bloqueio.
 */
export async function listarBloqueios(deps: Deps): Promise<BloqueioDaLista[]> {
  exigir(deps.quem, "ver", { tipo: "agenda" });
  const agora = agoraDe(deps);
  const hoje = hojeNaBahia(agora);
  const linhas = await banco()
    .select({
      id: bloqueio.id,
      de: bloqueio.de,
      ate: bloqueio.ate,
      diaInteiro: bloqueio.diaInteiro,
      faixaInicio: bloqueio.faixaInicio,
      faixaFim: bloqueio.faixaFim,
      motivo: bloqueio.motivo,
      criadoPor: pessoaEquipe.nome,
      cancelados: sql<number>`(select count(*)::int from ${agendamento} where ${agendamento.bloqueioId} = ${bloqueio.id})`,
    })
    .from(bloqueio)
    .innerJoin(pessoaEquipe, eq(pessoaEquipe.id, bloqueio.criadoPor))
    .where(and(isNull(bloqueio.removidoEm), gte(bloqueio.ate, hoje)))
    .orderBy(asc(bloqueio.de), asc(bloqueio.id));
  const servicos = await servicosDoBloqueio(
    banco(),
    linhas.map((l) => l.id),
  );
  return linhas.map((l) => {
    const seus = servicos.filter((s) => s.bloqueioId === l.id);
    return {
      ...l,
      faixaInicio: l.faixaInicio?.slice(0, 5) ?? null,
      faixaFim: l.faixaFim?.slice(0, 5) ?? null,
      servicos: seus.map((s) => s.nome),
      podeRemover: fimDoBloqueio(l).getTime() > agora.getTime() && seus.every((s) => pode(deps.quem, "bloquear_horario", { tipo: "servico", responsaveisIds: s.responsaveisIds })),
    };
  });
}

/** Os serviços em que `quem` pode bloquear (o seletor da tela “Bloquear horário”). */
export async function servicosQueBloqueia(deps: Deps): Promise<{ id: string; nome: string }[]> {
  exigir(deps.quem, "ver", { tipo: "agenda" });
  const [linhas, responsaveis] = await Promise.all([
    banco().select({ id: servico.id, nome: servico.nome }).from(servico).orderBy(asc(servico.nome), asc(servico.id)),
    banco().select().from(servicoResponsavel),
  ]);
  const responsaveisDo = responsaveisPorServico(responsaveis);
  return linhas.filter((s) => pode(deps.quem, "bloquear_horario", { tipo: "servico", responsaveisIds: responsaveisDo(s.id) }));
}
