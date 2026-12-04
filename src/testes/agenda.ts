import { asc, eq, inArray, sql } from "drizzle-orm";

import { banco } from "@/lib/db";
import { agendamento, atividade, bloqueio, bloqueioServico, notificacaoEquipe, pessoaAtendida, servico, servicoHorario, servicoResponsavel } from "@/lib/db/schema";
import type { QuemDaEquipe } from "@/lib/permissoes";
import { nomeParaBusca } from "@/lib/pessoas-atendidas/regras";

import { pessoaDaEquipe } from "./equipe";

/**
 * Ajudantes dos testes de integração da agenda (E67, E68). Cada arquivo cria os seus dados com um `criados`
 * próprio e chama `apagarCriados` no `afterAll`: o banco de integração é um só para a rodada inteira.
 */
export type Criados = { servicos: string[]; pessoas: string[]; equipe: string[] };
export const novosCriados = (): Criados => ({ servicos: [], pessoas: [], equipe: [] });

export async function apagarCriados(criados: Criados) {
  // Bloqueios dos serviços criados (o bloqueio_servico cascateia).
  if (criados.servicos.length) {
    const bloqueios = await banco().select({ id: bloqueioServico.bloqueioId }).from(bloqueioServico).where(inArray(bloqueioServico.servicoId, criados.servicos));
    // Agendamentos primeiro (as FKs são restrict); remarcação e suspensão cascateiam. A Atividade é só inserção e fica.
    await banco().delete(agendamento).where(inArray(agendamento.servicoId, criados.servicos));
    if (bloqueios.length) await banco().delete(bloqueio).where(inArray(bloqueio.id, [...new Set(bloqueios.map((b) => b.id))]));
  }
  if (criados.pessoas.length) {
    await banco().delete(agendamento).where(inArray(agendamento.pessoaAtendidaId, criados.pessoas));
    await banco().delete(pessoaAtendida).where(inArray(pessoaAtendida.titularId, criados.pessoas));
    await banco().delete(pessoaAtendida).where(inArray(pessoaAtendida.id, criados.pessoas));
  }
  if (criados.servicos.length) await banco().delete(servico).where(inArray(servico.id, criados.servicos));
  if (criados.equipe.length) await banco().delete(notificacaoEquipe).where(inArray(notificacaoEquipe.pessoaId, criados.equipe));
}

/** Pessoa da equipe guardada em `criados` (para apagar as notificações dela no fim). */
export async function membro(criados: Criados, perfil: QuemDaEquipe["perfil"]) {
  const quem = await pessoaDaEquipe(perfil);
  criados.equipe.push(quem.id);
  return quem;
}

/** Serviço de 30 min com uma faixa nas segundas, das 8h às 12h (ou nos dias pedidos). */
export async function novoServico(
  criados: Criados,
  {
    capacidade = 1,
    limiteMensal = null,
    indisponivel = false,
    responsaveis = [],
    dias = [1],
  }: { capacidade?: number; limiteMensal?: number | null; indisponivel?: boolean; responsaveis?: string[]; dias?: number[] } = {},
) {
  const adm = await pessoaDaEquipe("ADM");
  const nome = `Salão ${crypto.randomUUID().slice(0, 6)}`;
  const [s] = await banco()
    .insert(servico)
    .values({ nome, icone: "Scissors", duracaoMin: 30, capacidade, limiteMensal, indisponivel, criadoPor: adm.id, atualizadoPor: adm.id })
    .returning({ id: servico.id });
  criados.servicos.push(s!.id);
  await banco()
    .insert(servicoHorario)
    .values(dias.map((diaSemana) => ({ servicoId: s!.id, diaSemana, inicio: "08:00", fim: "12:00" })));
  if (responsaveis.length) await banco().insert(servicoResponsavel).values(responsaveis.map((pessoaId) => ({ servicoId: s!.id, pessoaId })));
  return { id: s!.id, nome };
}

export async function novaPessoa(criados: Criados, { celular = "77988881234", titularId }: { celular?: string | null; titularId?: string } = {}) {
  const autor = await pessoaDaEquipe("ATD");
  const nome = `Gilson ${crypto.randomUUID().slice(0, 6)}`;
  const [p] = await banco()
    .insert(pessoaAtendida)
    .values({
      nome,
      nomeBusca: nomeParaBusca(nome),
      celular,
      empresa: titularId ? null : "Viação",
      titularId: titularId ?? null,
      parentesco: titularId ? "Filho" : null,
      criadoPor: autor.id,
      atualizadoPor: autor.id,
    })
    .returning({ id: pessoaAtendida.id });
  criados.pessoas.push(p!.id);
  return { id: p!.id, nome };
}

type Estado = (typeof agendamento.$inferInsert)["estado"];

/** Um agendamento gravado direto, de 30 min. O cancelado leva o tipo e o motivo, como pede o banco (E68). */
export async function existente(servicoId: string, pessoaId: string, inicio: Date, estado: Estado = "confirmado", criadoPor?: string) {
  const cancelamento = estado === "cancelado" ? { canceladoPorTipo: "equipe" as const, canceladoEm: inicio, motivoCancelamento: "Teste" } : {};
  const [linha] = await banco()
    .insert(agendamento)
    .values({ servicoId, pessoaAtendidaId: pessoaId, inicio, fim: new Date(inicio.getTime() + 30 * 60_000), estado, origem: "balcao", criadoPor, ...cancelamento })
    .returning({ id: agendamento.id });
  return linha!.id;
}

export const lerAgendamento = async (id: string) => (await banco().select().from(agendamento).where(eq(agendamento.id, id)))[0]!;

/** As linhas da Atividade de um alvo, na ordem em que foram gravadas (id é uuidv7). */
export const atividadesDe = (id: string) => banco().select().from(atividade).where(eq(atividade.alvoId, id)).orderBy(asc(atividade.id));

/** Espera até alguma conexão ficar parada num lock (até 5 s), para a corrida acontecer de verdade. */
export async function esperarAlguemTravado() {
  for (let i = 0; i < 100; i++) {
    const [linha] = await banco().execute<{ n: number }>(
      sql`select count(*)::int as n from pg_stat_activity where wait_event_type = 'Lock' and datname = current_database()`,
    );
    if ((linha?.n ?? 0) > 0) return;
    await new Promise((ok) => setTimeout(ok, 50));
  }
}
