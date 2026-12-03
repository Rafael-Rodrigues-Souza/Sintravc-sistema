import { and, asc, eq, gte, inArray, lt, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { banco } from "@/lib/db";
import { agendamento, pessoaAtendida, pessoaEquipe, servico, servicoHorario, servicoResponsavel } from "@/lib/db/schema";
import { bahiaParaUtc, somarDias } from "@/lib/datas";
import { lerParametro } from "@/lib/parametros";
import { exigir, pode, type QuemDaEquipe } from "@/lib/permissoes";
import { faixaDoBanco, resumoDosHorarios, type Faixa, type IconeDeServico } from "@/lib/servicos/regras";

import { agoraDe, bloqueioDoHorario, bloqueiosNoPeriodo, ocupacaoDosHorarios, usoDaPessoa, type UsoDaPessoa } from "./contagens";
import { esquemaFiltroAgenda, FILTRO_MEUS, FILTRO_TODOS, servicoNoFiltro, type FiltroAgenda } from "./filtro";
import { bloqueioCobre, diaAceitaAgendamento, gradeDoDia, horariosDoDia } from "./regras";

export type { FiltroAgenda, UsoDaPessoa };

export type Deps = { quem: QuemDaEquipe; agora?: () => Date };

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
  | { tipo: "livre"; servicoId: string; inicio: string; vagas: number }
  /** Os horários do dia que um bloqueio cobre num serviço, do primeiro ao último, com o motivo (RN35, E68). */
  | { tipo: "bloqueado"; servicoId: string; inicio: string; fim: string; motivo: string };

export type DiaDaAgenda = { dia: string; itens: ItemDaAgenda[] };

/** Os serviços de todos, com os responsáveis, em ordem de nome. */
async function servicosComResponsaveis() {
  const [linhas, resp, faixas] = await Promise.all([
    banco().select().from(servico).orderBy(asc(servico.nome), asc(servico.id)),
    banco().select().from(servicoResponsavel),
    banco().select().from(servicoHorario),
  ]);
  return linhas.map((linha) => ({
    ...linha,
    responsaveisIds: resp.filter((r) => r.servicoId === linha.id).map((r) => r.pessoaId),
    faixas: faixas.filter((f) => f.servicoId === linha.id).map(faixaDoBanco) as Faixa[],
  }));
}

/** O filtro salvo da pessoa, ou o padrão do perfil: o Atendimento abre em “Meus serviços” (RN21). */
export async function filtroDaPessoa(deps: Deps): Promise<FiltroAgenda> {
  exigir(deps.quem, "ver", { tipo: "agenda" });
  const [linha] = await banco().select({ filtro: pessoaEquipe.filtroAgenda }).from(pessoaEquipe).where(eq(pessoaEquipe.id, deps.quem.id));
  // Um filtro salvo num formato antigo ou estragado volta ao padrão.
  const salvo = esquemaFiltroAgenda.safeParse(linha?.filtro);
  if (salvo.success) return salvo.data;
  return deps.quem.perfil === "ATD" ? FILTRO_MEUS : FILTRO_TODOS;
}

/** Guarda o filtro escolhido (RN21). Preferência da pessoa: não vai para a Atividade. */
export async function salvarFiltro(filtro: FiltroAgenda, deps: Deps): Promise<void> {
  exigir(deps.quem, "ver", { tipo: "agenda" });
  await banco().update(pessoaEquipe).set({ filtroAgenda: filtro }).where(eq(pessoaEquipe.id, deps.quem.id));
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
  const agora = agoraDe(deps);
  const [todos, antecedenciaDias] = await Promise.all([servicosComResponsaveis(), lerParametro("agendamento.antecedencia_maxima_dias")]);

  const servicos: ServicoDaAgenda[] = todos.map((cadastrado) => ({
    id: cadastrado.id,
    nome: cadastrado.nome,
    icone: cadastrado.icone as IconeDeServico,
    duracaoMin: cadastrado.duracaoMin,
    capacidade: cadastrado.capacidade,
    limiteMensal: cadastrado.limiteMensal,
    indisponivel: cadastrado.indisponivel,
    horarios: resumoDosHorarios(cadastrado.faixas),
    meu: cadastrado.responsaveisIds.includes(deps.quem.id),
    podeMarcar: pode(deps.quem, "agendar_balcao", { tipo: "agenda", servico: { responsaveisIds: cadastrado.responsaveisIds } }),
  }));
  const visiveis = servicos.filter((visto) => servicoNoFiltro(filtro, visto)).map((visto) => visto.id);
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

  const bloqueios = await bloqueiosNoPeriodo(banco(), visiveis, ordenados[0]!, ordenados.at(-1)!);
  const ordemDoTipo = { agendamento: 0, bloqueado: 1, livre: 2 } as const;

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
    // Um item por bloqueio e serviço no dia, do primeiro ao último horário coberto da grade.
    for (const visto of todos.filter((t) => visiveis.includes(t.id))) {
      const grade = gradeDoDia({ faixas: visto.faixas, duracaoMin: visto.duracaoMin, dia });
      for (const b of bloqueios.filter((x) => x.servicoId === visto.id)) {
        const cobertos = grade.filter((h) => bloqueioCobre(b, h));
        if (cobertos.length) {
          itens.push({ tipo: "bloqueado", servicoId: visto.id, inicio: cobertos[0]!.inicio.toISOString(), fim: cobertos.at(-1)!.fim.toISOString(), motivo: b.motivo });
        }
      }
    }
    if (diaAceitaAgendamento(dia, agora, antecedenciaDias)) {
      for (const aberto of todos.filter((t) => visiveis.includes(t.id) && !t.indisponivel)) {
        for (const h of horariosDoDia({ faixas: aberto.faixas, duracaoMin: aberto.duracaoMin, dia, agora, antecedenciaDias })) {
          if (bloqueioDoHorario(bloqueios, aberto.id, h)) continue;
          // `linhas` já é “todo agendamento não cancelado”: a mesma conta de ocupacaoDosHorarios (RN36).
          const ocupados = doDia.filter((l) => l.servicoId === aberto.id && l.inicio.getTime() === h.inicio.getTime()).length;
          if (ocupados < aberto.capacidade) itens.push({ tipo: "livre", servicoId: aberto.id, inicio: h.inicio.toISOString(), vagas: aberto.capacidade - ocupados });
        }
      }
    }
    // Por horário; no mesmo horário, os agendamentos, depois o bloqueio e por último o “Livre”.
    itens.sort((a, b) => a.inicio.localeCompare(b.inicio) || ordemDoTipo[a.tipo] - ordemDoTipo[b.tipo]);
    return { dia, itens };
  });
  return { servicos, visiveis, dias: resultado };
}

/**
 * Os horários que ainda dá para marcar num serviço e dia (sem os lotados, RN36, e sem os bloqueados, RN35) e, com a pessoa escolhida,
 * o uso dela (RN25, RN26), com as mesmas contas de `agendar()` (contagens.ts). Quem decide é `agendar()`.
 */
export async function horariosLivres(
  { servicoId, dia, pessoaAtendidaId }: { servicoId: string; dia: string; pessoaAtendidaId?: string | null },
  deps: Deps,
): Promise<{ horarios: { inicio: string; vagas: number }[]; uso: UsoDaPessoa | null }> {
  const agora = agoraDe(deps);
  const escolhido = (await servicosComResponsaveis()).find((t) => t.id === servicoId);
  if (!escolhido) return { horarios: [], uso: null };
  exigir(deps.quem, "agendar_balcao", { tipo: "agenda", servico: { responsaveisIds: escolhido.responsaveisIds } });
  if (escolhido.indisponivel) return { horarios: [], uso: null };

  const [antecedenciaDias, ativosPermitidos] = await Promise.all([
    lerParametro("agendamento.antecedencia_maxima_dias"),
    lerParametro("agendamento.ativos_por_servico_por_pessoa"),
  ]);
  const bloqueios = await bloqueiosNoPeriodo(banco(), [escolhido.id], dia, dia);
  const grade = horariosDoDia({ faixas: escolhido.faixas, duracaoMin: escolhido.duracaoMin, dia, agora, antecedenciaDias }).filter(
    (h) => !bloqueioDoHorario(bloqueios, escolhido.id, h),
  );
  const ocupacao = await ocupacaoDosHorarios(banco(), escolhido.id, grade.map((h) => h.inicio));
  const horarios = grade
    .map((h) => ({ inicio: h.inicio.toISOString(), vagas: escolhido.capacidade - (ocupacao.get(h.inicio.getTime()) ?? 0) }))
    .filter((h) => h.vagas > 0);

  const uso = pessoaAtendidaId
    ? await usoDaPessoa(banco(), { pessoaAtendidaId, servico: escolhido, inicio: bahiaParaUtc(dia, "12:00") ?? agora, agora, ativosPermitidos })
    : null;
  return { horarios, uso };
}

/** Se `quem` marca em algum serviço disponível (a aba Pessoas atendidas mostra “Agendar” só assim). */
export async function marcaEmAlgumServico(deps: Deps): Promise<boolean> {
  exigir(deps.quem, "ver", { tipo: "agenda" });
  return (await servicosComResponsaveis()).some(
    (cadastrado) => !cadastrado.indisponivel && pode(deps.quem, "agendar_balcao", { tipo: "agenda", servico: { responsaveisIds: cadastrado.responsaveisIds } }),
  );
}
