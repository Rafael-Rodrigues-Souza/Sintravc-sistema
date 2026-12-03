import { and, eq, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";

import { registrarAtividade } from "@/lib/atividade";
import { banco, type Transacao } from "@/lib/db";
import { agendamento, suspensao } from "@/lib/db/schema";
import { lerParametro } from "@/lib/parametros";
import type { QuemDaEquipe } from "@/lib/permissoes";

import { ErroAgenda, motivoLimpo, travar, type Deps } from "./agendar";
import { atendimentoParaAcao, detalheDoAtendimento, rotuloDoAtendimento, type AtendimentoParaAcao } from "./atendimento";
import { agoraDe, suspensaoAtiva } from "./contagens";
import { mesDoAtendimento } from "./regras";

/** O resultado da presença: a ação é “Atendido · Faltou” e o estado, Concluído ou Faltou (E18). */
export const RESULTADOS_DA_PRESENCA = ["concluido", "faltou"] as const;
export type ResultadoDaPresenca = (typeof RESULTADOS_DA_PRESENCA)[number];

export const esquemaPresenca = z.object({ id: z.string(), resultado: z.enum(RESULTADOS_DA_PRESENCA) });
export const esquemaCorrecao = esquemaPresenca.extend({ motivo: z.string().max(2000) });

type Saida = { suspensaAte: string | null };

/**
 * Registra a presença (E18, RN30, E68): só em confirmado ou Pendente de registro e só a partir do horário do
 * atendimento. Registrar um pendente é registro normal, sem motivo. Faltou pode suspender (RN31).
 */
export async function registrarPresenca(entrada: z.infer<typeof esquemaPresenca>, deps: Deps): Promise<Saida> {
  const pedido = esquemaPresenca.safeParse(entrada);
  if (!pedido.success) throw new ErroAgenda("dados", "Escolha Atendido ou Faltou.");
  const { id, resultado } = pedido.data;
  const agora = agoraDe(deps);
  const regras = await regrasDaSuspensao();

  return banco().transaction(async (tx) => {
    const a = await atendimentoParaAcao(tx, id, deps.quem, "registrar_presenca");
    if (a.linha.estado !== "confirmado" && a.linha.estado !== "pendente_registro") {
      throw new ErroAgenda("estado", a.linha.estado === "cancelado" ? "Este atendimento foi cancelado." : "A presença já foi registrada. Para trocar, use Corrigir presença.");
    }
    if (agora.getTime() < a.linha.inicio.getTime()) throw new ErroAgenda("cedo", "A presença só pode ser registrada a partir do horário do atendimento.");

    await travar(tx, `agenda-faltas:${a.pessoa.id}`);
    await gravarPresenca(tx, a, resultado, deps.quem, agora);
    const suspensa = await acertarSuspensao(tx, { a, quem: deps.quem, agora, regras, motivo: null });
    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: deps.quem.id },
      acao: "agendamento.presenca",
      area: "agenda",
      alvo: { tipo: "agendamento", id: a.linha.id, rotulo: rotuloDoAtendimento(a) },
      detalhe: { ...detalheDoAtendimento(a), de: a.linha.estado, para: resultado, ...(suspensa.criada ? { suspensao_ate: suspensa.ate } : {}) },
    });
    return { suspensaAte: suspensa.ate };
  });
}

/**
 * Corrige uma presença já registrada (E68): troca Concluído por Faltou ou o contrário, com motivo, pelas
 * mesmas pessoas que registram. Pode criar a suspensão ou encerrá-la (quando as faltas do mês ficam abaixo
 * do limite).
 */
export async function corrigirPresenca(entrada: z.infer<typeof esquemaCorrecao>, deps: Deps): Promise<Saida> {
  const pedido = esquemaCorrecao.safeParse(entrada);
  if (!pedido.success) throw new ErroAgenda("dados", "Escolha Atendido ou Faltou e escreva o motivo.");
  const { id, resultado } = pedido.data;
  const agora = agoraDe(deps);
  const regras = await regrasDaSuspensao();

  return banco().transaction(async (tx) => {
    const a = await atendimentoParaAcao(tx, id, deps.quem, "corrigir_presenca");
    if ((a.linha.estado !== "concluido" && a.linha.estado !== "faltou") || a.linha.estado === resultado) {
      throw new ErroAgenda("estado", "Só dá para corrigir uma presença já registrada, para o outro resultado.");
    }
    const motivo = motivoLimpo(pedido.data.motivo, "Escreva o motivo da correção");

    await travar(tx, `agenda-faltas:${a.pessoa.id}`);
    await gravarPresenca(tx, a, resultado, deps.quem, agora);
    const suspensa = await acertarSuspensao(tx, { a, quem: deps.quem, agora, regras, motivo });
    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: deps.quem.id },
      acao: "agendamento.corrigir_presenca",
      area: "agenda",
      alvo: { tipo: "agendamento", id: a.linha.id, rotulo: rotuloDoAtendimento(a) },
      detalhe: {
        ...detalheDoAtendimento(a),
        de: a.linha.estado,
        para: resultado,
        ...(suspensa.criada ? { suspensao_ate: suspensa.ate } : {}),
        ...(suspensa.encerrada ? { suspensao_encerrada: true } : {}),
      },
      motivo,
    });
    return { suspensaAte: suspensa.ate };
  });
}

async function regrasDaSuspensao() {
  const [faltas, dias] = await Promise.all([lerParametro("agendamento.faltas_para_suspensao"), lerParametro("agendamento.suspensao_dias")]);
  return { faltas, dias };
}

async function gravarPresenca(tx: Transacao, a: AtendimentoParaAcao, resultado: ResultadoDaPresenca, quem: QuemDaEquipe, agora: Date) {
  await tx.update(agendamento).set({ estado: resultado, presencaPor: quem.id, presencaEm: agora }).where(eq(agendamento.id, a.linha.id));
}

/** Faltas da pessoa no mês da Bahia do atendimento, em qualquer serviço (RN31). Lê depois de gravar a presença. */
async function faltasNoMes(tx: Transacao, pessoaId: string, inicio: Date): Promise<number> {
  const mes = mesDoAtendimento(inicio);
  const [linha] = await tx
    .select({ total: sql<number>`count(*)::int` })
    .from(agendamento)
    .where(and(eq(agendamento.pessoaAtendidaId, pessoaId), eq(agendamento.estado, "faltou"), gte(agendamento.inicio, mes.inicio), lt(agendamento.inicio, mes.fim)));
  return linha?.total ?? 0;
}

/**
 * Acerta a suspensão depois da presença, na mesma transação (RN31, E29, E68):
 * - com as faltas do mês no limite e a pessoa sem suspensão valendo, cria uma de N dias a partir de agora.
 *   Já suspensa, não cria outra nem estende a atual;
 * - corrigindo uma falta: se a suspensão valendo veio de uma falta do mesmo mês e as faltas desse mês ficaram
 *   abaixo do limite, encerra.
 */
async function acertarSuspensao(
  tx: Transacao,
  { a, quem, agora, regras, motivo }: { a: AtendimentoParaAcao; quem: QuemDaEquipe; agora: Date; regras: { faltas: number; dias: number }; motivo: string | null },
): Promise<{ ate: string | null; criada: boolean; encerrada: boolean }> {
  const faltas = await faltasNoMes(tx, a.pessoa.id, a.linha.inicio);
  const ativa = await suspensaoAtiva(tx, a.pessoa.id, agora);
  const alvo = { tipo: "pessoa_atendida", id: a.pessoa.id, rotulo: a.pessoa.nome };

  if (!ativa) {
    if (faltas < regras.faltas) return { ate: null, criada: false, encerrada: false };
    const fim = new Date(agora.getTime() + regras.dias * 24 * 60 * 60_000);
    const [criada] = await tx
      .insert(suspensao)
      .values({ pessoaAtendidaId: a.pessoa.id, inicio: agora, fim, faltaAgendamentoId: a.linha.id })
      .returning({ id: suspensao.id });
    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: quem.id },
      acao: "suspensao.criar",
      area: "agenda",
      alvo,
      detalhe: { suspensao_id: criada!.id, agendamento_id: a.linha.id, servico: a.servico.nome, faltas_no_mes: faltas, ate: fim.toISOString() },
    });
    return { ate: fim.toISOString(), criada: true, encerrada: false };
  }

  if (motivo !== null && faltas < regras.faltas) {
    const [falta] = await tx.select({ inicio: agendamento.inicio }).from(agendamento).where(eq(agendamento.id, ativa.faltaAgendamentoId));
    const mesmoMes = falta && mesDoAtendimento(falta.inicio).inicio.getTime() === mesDoAtendimento(a.linha.inicio).inicio.getTime();
    if (mesmoMes) {
      await tx.update(suspensao).set({ encerradaEm: agora, encerradaPor: quem.id, motivoEncerramento: motivo }).where(eq(suspensao.id, ativa.id));
      await registrarAtividade(tx, {
        ator: { tipo: "pessoa", id: quem.id },
        acao: "suspensao.encerrar",
        area: "agenda",
        alvo,
        detalhe: { suspensao_id: ativa.id, agendamento_id: a.linha.id, faltas_no_mes: faltas },
        motivo,
      });
      return { ate: null, criada: false, encerrada: true };
    }
  }
  return { ate: ativa.fim.toISOString(), criada: false, encerrada: false };
}
