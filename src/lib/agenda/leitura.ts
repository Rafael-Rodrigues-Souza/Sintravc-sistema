import { and, asc, eq, gt, gte, inArray, lt, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { banco } from "@/lib/db";
import { agendamento, pessoaAtendida, pessoaEquipe, servico, servicoHorario, servicoResponsavel } from "@/lib/db/schema";
import { bahiaParaUtc, somarDias } from "@/lib/datas";
import { lerParametro } from "@/lib/parametros";
import { exigir, pode, type QuemDaEquipe } from "@/lib/permissoes";
import { faixaDoBanco, resumoDosHorarios, type Faixa, type IconeDeServico } from "@/lib/servicos/regras";

import { diaAceitaAgendamento, ESTADOS_DO_LIMITE, horariosDoDia, mesDoAtendimento } from "./regras";

export type Deps = { quem: QuemDaEquipe; agora?: () => Date };

/** O filtro da agenda (RN21): os serviços da pessoa, todos ou um serviço. */
export type FiltroAgenda = "meus" | "todos" | (string & {});

export type ServicoDaAgenda = {
  id: string;
  nome: string;
  icone: IconeDeServico;
  duracaoMin: number;
  capacidade: number;
  limiteMensal: number | null;
  indisponivel: boolean;
  horarios: string[];
  /** `quem` é responsável (para “Meus serviços”). */
  meu: boolean;
  /** `quem` pode marcar aqui (o servidor confere de novo em `agendar`). Nos outros, só consulta (RN56). */
  podeMarcar: boolean;
};

export type EstadoDoAgendamento = (typeof agendamento.$inferSelect)["estado"];

export type ItemDaAgenda =
  | {
      tipo: "agendamento";
      id: string;
      servicoId: string;
      inicio: string;
      pessoa: string;
      /** Nome do titular, quando a pessoa é dependente. */
      titular: string | null;
      estado: EstadoDoAgendamento;
      origem: (typeof agendamento.$inferSelect)["origem"];
      excecao: boolean;
    }
  /** Horário com lugar e que ainda aceita agendamento. */
  | { tipo: "livre"; servicoId: string; inicio: string; vagas: number };

export type DiaDaAgenda = { dia: string; itens: ItemDaAgenda[] };

/** Os serviços de todos, com os responsáveis, em ordem de nome. */
async function servicosComResponsaveis() {
  const [linhas, resp, faixas] = await Promise.all([
    banco().select().from(servico).orderBy(asc(servico.nome), asc(servico.id)),
    banco().select().from(servicoResponsavel),
    banco().select().from(servicoHorario),
  ]);
  return linhas.map((s) => ({
    ...s,
    responsaveisIds: resp.filter((r) => r.servicoId === s.id).map((r) => r.pessoaId),
    faixas: faixas.filter((f) => f.servicoId === s.id).map(faixaDoBanco) as Faixa[],
  }));
}

/** O filtro salvo da pessoa, ou o padrão do perfil: o Atendimento abre em “Meus serviços” (RN21). */
export async function filtroDaPessoa(deps: Deps): Promise<FiltroAgenda> {
  exigir(deps.quem, "ver", { tipo: "agenda" });
  const [linha] = await banco().select({ filtro: pessoaEquipe.filtroAgenda }).from(pessoaEquipe).where(eq(pessoaEquipe.id, deps.quem.id));
  return linha?.filtro?.servico ?? (deps.quem.perfil === "ATD" ? "meus" : "todos");
}

/** Guarda o filtro escolhido (RN21). Preferência da pessoa: não vai para a Atividade. */
export async function salvarFiltro(filtro: FiltroAgenda, deps: Deps): Promise<void> {
  exigir(deps.quem, "ver", { tipo: "agenda" });
  await banco().update(pessoaEquipe).set({ filtroAgenda: { servico: filtro } }).where(eq(pessoaEquipe.id, deps.quem.id));
}

/**
 * A agenda de um ou mais dias (E67, RF56). Todos que veem a agenda veem a grade e os nomes de todos os
 * serviços (RN56); `podeMarcar` diz em quais a pessoa marca. Mostra os agendamentos não cancelados e os
 * horários com lugar que ainda aceitam agendamento.
 */
export async function agendaDosDias(
  { dias, filtro }: { dias: string[]; filtro: FiltroAgenda },
  deps: Deps,
): Promise<{ servicos: ServicoDaAgenda[]; visiveis: string[]; dias: DiaDaAgenda[] }> {
  exigir(deps.quem, "ver", { tipo: "agenda" });
  const agora = (deps.agora ?? (() => new Date()))();
  const [todos, antecedenciaDias] = await Promise.all([servicosComResponsaveis(), lerParametro("agendamento.antecedencia_maxima_dias")]);

  const servicos: ServicoDaAgenda[] = todos.map((s) => ({
    id: s.id,
    nome: s.nome,
    icone: s.icone as IconeDeServico,
    duracaoMin: s.duracaoMin,
    capacidade: s.capacidade,
    limiteMensal: s.limiteMensal,
    indisponivel: s.indisponivel,
    horarios: resumoDosHorarios(s.faixas),
    meu: s.responsaveisIds.includes(deps.quem.id),
    podeMarcar: pode(deps.quem, "agendar_balcao", { tipo: "agenda", servico: { responsaveisIds: s.responsaveisIds } }),
  }));
  const visiveis = servicos.filter((s) => (filtro === "todos" ? true : filtro === "meus" ? s.meu : s.id === filtro)).map((s) => s.id);
  if (visiveis.length === 0 || dias.length === 0) return { servicos, visiveis, dias: dias.map((dia) => ({ dia, itens: [] })) };

  const ordenados = [...dias].sort();
  const de = bahiaParaUtc(ordenados[0]!, "00:00")!;
  const ate = bahiaParaUtc(somarDias(ordenados.at(-1)!, 1), "00:00")!;
  const titular = alias(pessoaAtendida, "titular");
  const linhas = await banco()
    .select({
      id: agendamento.id,
      servicoId: agendamento.servicoId,
      inicio: agendamento.inicio,
      estado: agendamento.estado,
      origem: agendamento.origem,
      excecao: agendamento.excecaoLimite,
      pessoa: pessoaAtendida.nome,
      titular: titular.nome,
    })
    .from(agendamento)
    .innerJoin(pessoaAtendida, eq(pessoaAtendida.id, agendamento.pessoaAtendidaId))
    .leftJoin(titular, eq(titular.id, pessoaAtendida.titularId))
    .where(and(inArray(agendamento.servicoId, visiveis), ne(agendamento.estado, "cancelado"), gte(agendamento.inicio, de), lt(agendamento.inicio, ate)))
    .orderBy(asc(agendamento.inicio), asc(agendamento.id));

  const resultado = dias.map((dia): DiaDaAgenda => {
    const inicioDoDia = bahiaParaUtc(dia, "00:00")!.getTime();
    const fimDoDia = bahiaParaUtc(somarDias(dia, 1), "00:00")!.getTime();
    const doDia = linhas.filter((l) => l.inicio.getTime() >= inicioDoDia && l.inicio.getTime() < fimDoDia);
    const itens: ItemDaAgenda[] = doDia.map((l) => ({
      tipo: "agendamento",
      id: l.id,
      servicoId: l.servicoId,
      inicio: l.inicio.toISOString(),
      pessoa: l.pessoa,
      titular: l.titular,
      estado: l.estado,
      origem: l.origem,
      excecao: l.excecao,
    }));
    if (diaAceitaAgendamento(dia, agora, antecedenciaDias)) {
      for (const s of todos.filter((t) => visiveis.includes(t.id) && !t.indisponivel)) {
        for (const h of horariosDoDia({ faixas: s.faixas, duracaoMin: s.duracaoMin, dia, agora, antecedenciaDias })) {
          const ocupados = doDia.filter((l) => l.servicoId === s.id && l.inicio.getTime() === h.inicio.getTime()).length;
          if (ocupados < s.capacidade) itens.push({ tipo: "livre", servicoId: s.id, inicio: h.inicio.toISOString(), vagas: s.capacidade - ocupados });
        }
      }
    }
    // Por horário; no mesmo horário, os agendamentos antes do “Livre”.
    itens.sort((a, b) => a.inicio.localeCompare(b.inicio) || (a.tipo === b.tipo ? 0 : a.tipo === "agendamento" ? -1 : 1));
    return { dia, itens };
  });
  return { servicos, visiveis, dias: resultado };
}

export type UsoDaPessoa = {
  /** Já tem um confirmado no futuro neste serviço (RN25): não dá para marcar outro. */
  ativoEm: string | null;
  /** Quantos contam no limite no mês do dia escolhido (RN26). */
  usadosNoMes: number;
  limiteMensal: number | null;
};

/**
 * Os horários que ainda dá para marcar num serviço e dia (sem os lotados, RN36) e, com a pessoa escolhida,
 * o uso dela (RN25, RN26), para a tela avisar antes. Quem decide de verdade é `agendar()`.
 */
export async function horariosLivres(
  { servicoId, dia, pessoaAtendidaId }: { servicoId: string; dia: string; pessoaAtendidaId?: string | null },
  deps: Deps,
): Promise<{ horarios: { inicio: string; vagas: number }[]; uso: UsoDaPessoa | null }> {
  const agora = (deps.agora ?? (() => new Date()))();
  const s = (await servicosComResponsaveis()).find((t) => t.id === servicoId);
  if (!s) return { horarios: [], uso: null };
  exigir(deps.quem, "agendar_balcao", { tipo: "agenda", servico: { responsaveisIds: s.responsaveisIds } });
  if (s.indisponivel) return { horarios: [], uso: null };

  const antecedenciaDias = await lerParametro("agendamento.antecedencia_maxima_dias");
  const grade = horariosDoDia({ faixas: s.faixas, duracaoMin: s.duracaoMin, dia, agora, antecedenciaDias });
  let horarios: { inicio: string; vagas: number }[] = [];
  if (grade.length) {
    const contagem = await banco()
      .select({ inicio: agendamento.inicio, total: sql<number>`count(*)::int` })
      .from(agendamento)
      .where(and(eq(agendamento.servicoId, s.id), ne(agendamento.estado, "cancelado"), inArray(agendamento.inicio, grade.map((h) => h.inicio))))
      .groupBy(agendamento.inicio);
    horarios = grade
      .map((h) => ({ inicio: h.inicio.toISOString(), vagas: s.capacidade - (contagem.find((c) => c.inicio.getTime() === h.inicio.getTime())?.total ?? 0) }))
      .filter((h) => h.vagas > 0);
  }

  let uso: UsoDaPessoa | null = null;
  if (pessoaAtendidaId) {
    const daPessoa = and(eq(agendamento.pessoaAtendidaId, pessoaAtendidaId), eq(agendamento.servicoId, s.id));
    const mes = mesDoAtendimento(bahiaParaUtc(dia, "12:00") ?? agora);
    const [[ativo], [noMes]] = await Promise.all([
      banco()
        .select({ inicio: agendamento.inicio })
        .from(agendamento)
        .where(and(daPessoa, eq(agendamento.estado, "confirmado"), gt(agendamento.inicio, agora)))
        .orderBy(asc(agendamento.inicio))
        .limit(1),
      banco()
        .select({ total: sql<number>`count(*)::int` })
        .from(agendamento)
        .where(and(daPessoa, inArray(agendamento.estado, [...ESTADOS_DO_LIMITE]), gte(agendamento.inicio, mes.inicio), lt(agendamento.inicio, mes.fim))),
    ]);
    uso = { ativoEm: ativo?.inicio.toISOString() ?? null, usadosNoMes: noMes?.total ?? 0, limiteMensal: s.limiteMensal };
  }
  return { horarios, uso };
}

