import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { banco } from "@/lib/db";
import { agendamento, atividade, pessoaAtendida, pessoaEquipe, servico, servicoResponsavel } from "@/lib/db/schema";
import { exigir, pode, type QuemDaEquipe } from "@/lib/permissoes";
import { ehUuid } from "@/lib/uuid";

import type { Deps } from "./agendar";
import { contatoDaPessoa, responsaveisPorServico, type ContatoDaPessoa } from "./atendimento";
import { agoraDe, suspensaoAtiva } from "./contagens";
import type { EstadoDoAgendamento } from "./leitura";
import { textoDoHistorico } from "./textos-do-historico";

export type ItemDoHistorico = {
  id: string;
  quando: string;
  /** Nome de quem fez, ou “Sistema”. */
  quem: string;
  titulo: string;
  linha: string | null;
  motivo: string | null;
};

export type AtendimentoDaPessoa = { id: string; inicio: string; servico: string; estado: EstadoDoAgendamento; motivoCancelamento: string | null };

export type DetalheDoAtendimento = {
  id: string;
  estado: EstadoDoAgendamento;
  inicio: string;
  fim: string;
  origem: (typeof agendamento.$inferSelect)["origem"];
  excecaoLimite: boolean;
  motivoExcecao: string | null;
  servico: { id: string; nome: string; duracaoMin: number };
  pessoa: { id: string; nome: string; titular: string | null; parentesco: string | null };
  contato: ContatoDaPessoa | null;
  cancelamento: { tipo: string; motivo: string; mensagem: string | null } | null;
  /** O que `quem` pode fazer agora (o servidor confere de novo em cada ação). */
  pode: { presenca: boolean; presencaMaisTarde: boolean; corrigir: boolean; cancelar: boolean; remarcar: boolean };
  suspensaAte: string | null;
  historico: ItemDoHistorico[];
  /** Os outros atendimentos da pessoa que `quem` pode abrir (E11, RN56), do mais novo ao mais antigo. */
  outros: AtendimentoDaPessoa[];
};

/** Os ids dos serviços cujo atendimento `quem` pode abrir (ADM e ADM Atendimento, todos; o ATD, os seus). */
async function servicosQueAbre(quem: QuemDaEquipe): Promise<Set<string>> {
  const [linhas, responsaveis] = await Promise.all([banco().select({ id: servico.id }).from(servico), banco().select().from(servicoResponsavel)]);
  const responsaveisDo = responsaveisPorServico(responsaveis);
  return new Set(linhas.filter((s) => pode(quem, "abrir_detalhe", { tipo: "agenda", servico: { responsaveisIds: responsaveisDo(s.id) } })).map((s) => s.id));
}

/**
 * O histórico do atendimento (E68), da Atividade (`alvo_tipo = agendamento`), em ordem de gravação (o id é
 * uuidv7). Só leitura (RN18). Quem pode abrir o atendimento vê o histórico dele, sem depender de `atividade.ver`.
 */
async function historicoDo(id: string): Promise<ItemDoHistorico[]> {
  const linhas = await banco()
    .select({ id: atividade.id, quando: atividade.quando, acao: atividade.acao, detalhe: atividade.detalhe, motivo: atividade.motivo, atorTipo: atividade.atorTipo, nome: pessoaEquipe.nome })
    .from(atividade)
    .leftJoin(pessoaEquipe, sql`${pessoaEquipe.id}::text = ${atividade.atorId}`)
    .where(and(eq(atividade.alvoTipo, "agendamento"), eq(atividade.alvoId, id)))
    .orderBy(asc(atividade.id));
  return linhas.map((l) => ({
    id: l.id,
    quando: l.quando.toISOString(),
    quem: l.atorTipo === "sistema" ? "Sistema" : (l.nome ?? "Pessoa removida"),
    ...textoDoHistorico(l.acao, l.detalhe),
    motivo: l.motivo,
  }));
}

/** Os atendimentos da pessoa nos serviços que `quem` abre, do mais novo ao mais antigo. */
async function atendimentosVisiveis(pessoaId: string, servicos: Set<string>): Promise<AtendimentoDaPessoa[]> {
  if (servicos.size === 0) return [];
  const linhas = await banco()
    .select({ id: agendamento.id, inicio: agendamento.inicio, servico: servico.nome, estado: agendamento.estado, motivoCancelamento: agendamento.motivoCancelamento })
    .from(agendamento)
    .innerJoin(servico, eq(servico.id, agendamento.servicoId))
    .where(and(eq(agendamento.pessoaAtendidaId, pessoaId), inArray(agendamento.servicoId, [...servicos])))
    .orderBy(desc(agendamento.inicio), desc(agendamento.id));
  return linhas.map((l) => ({ ...l, inicio: l.inicio.toISOString() }));
}

/**
 * O detalhe do atendimento (RF57, E68): exige `abrir_detalhe` no serviço. Devolve null quando o atendimento
 * não existe (a tela mostra o aviso).
 */
export async function detalheDoAtendimento(id: string, deps: Deps): Promise<DetalheDoAtendimento | null> {
  if (!ehUuid(id)) return null;
  const agora = agoraDe(deps);
  const titular = alias(pessoaAtendida, "titular");
  const [linha] = await banco()
    .select({
      a: agendamento,
      servico: { id: servico.id, nome: servico.nome, duracaoMin: servico.duracaoMin },
      pessoa: { id: pessoaAtendida.id, nome: pessoaAtendida.nome, parentesco: pessoaAtendida.parentesco },
      titular: titular.nome,
    })
    .from(agendamento)
    .innerJoin(servico, eq(servico.id, agendamento.servicoId))
    .innerJoin(pessoaAtendida, eq(pessoaAtendida.id, agendamento.pessoaAtendidaId))
    .leftJoin(titular, eq(titular.id, pessoaAtendida.titularId))
    .where(eq(agendamento.id, id));
  if (!linha) return null;
  const responsaveisIds = (await banco().select({ id: servicoResponsavel.pessoaId }).from(servicoResponsavel).where(eq(servicoResponsavel.servicoId, linha.servico.id))).map(
    (r) => r.id,
  );
  const recurso = { tipo: "agenda", servico: { responsaveisIds } } as const;
  exigir(deps.quem, "abrir_detalhe", recurso);

  const a = linha.a;
  const aberto = a.estado === "confirmado" || a.estado === "pendente_registro";
  const podePresenca = pode(deps.quem, "registrar_presenca", recurso);
  const [historico, outros, contato, suspensa] = await Promise.all([
    historicoDo(a.id),
    servicosQueAbre(deps.quem).then((servicos) => atendimentosVisiveis(linha.pessoa.id, servicos)),
    contatoDaPessoa(banco(), linha.pessoa.id),
    suspensaoAtiva(banco(), linha.pessoa.id, agora),
  ]);
  return {
    id: a.id,
    estado: a.estado,
    inicio: a.inicio.toISOString(),
    fim: a.fim.toISOString(),
    origem: a.origem,
    excecaoLimite: a.excecaoLimite,
    motivoExcecao: a.motivoExcecao,
    servico: linha.servico,
    pessoa: { ...linha.pessoa, titular: linha.titular },
    contato,
    cancelamento: a.estado === "cancelado" ? { tipo: a.canceladoPorTipo ?? "equipe", motivo: a.motivoCancelamento ?? "", mensagem: a.mensagemPessoa } : null,
    pode: {
      presenca: aberto && podePresenca && agora.getTime() >= a.inicio.getTime(),
      presencaMaisTarde: aberto && podePresenca && agora.getTime() < a.inicio.getTime(),
      corrigir: (a.estado === "concluido" || a.estado === "faltou") && pode(deps.quem, "corrigir_presenca", recurso),
      cancelar: a.estado === "confirmado" && pode(deps.quem, "cancelar", recurso),
      remarcar: a.estado === "confirmado" && pode(deps.quem, "remarcar", recurso),
    },
    suspensaAte: suspensa?.fim.toISOString() ?? null,
    historico,
    outros: outros.filter((o) => o.id !== a.id),
  };
}

/**
 * A aba Atendimentos do cadastro da pessoa atendida (E68): todos os atendimentos dela que `quem` pode abrir
 * (o ATD, só os dos seus serviços, E11, RN56), cada um abrindo o detalhe.
 */
export async function atendimentosDaPessoa(pessoaId: string, deps: Deps): Promise<AtendimentoDaPessoa[]> {
  exigir(deps.quem, "ver", { tipo: "pessoa_atendida" });
  if (!ehUuid(pessoaId)) return [];
  return atendimentosVisiveis(pessoaId, await servicosQueAbre(deps.quem));
}

/**
 * Até quando a pessoa está suspensa por faltas (RN31, E68), ou null. Vale para qualquer serviço, então o Novo
 * agendamento mostra o aviso em “Para quem”, logo ao escolher a pessoa (E29).
 */
export async function suspensaoDaPessoa(pessoaId: string, deps: Deps): Promise<string | null> {
  exigir(deps.quem, "ver", { tipo: "pessoa_atendida" });
  if (!ehUuid(pessoaId)) return null;
  return (await suspensaoAtiva(banco(), pessoaId, agoraDe(deps)))?.fim.toISOString() ?? null;
}
