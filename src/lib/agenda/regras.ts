import { bahiaEmCampos, bahiaParaUtc, somarDias } from "@/lib/datas";

/**
 * Regras puras da agenda (E67): a grade de horários de um dia, o mês do limite e os estados que contam.
 * Sem banco: quem lê os parâmetros e conta os agendamentos é `agendar()`.
 */

export type FaixaDoDia = { diaSemana: number; inicio: string; fim: string };
export type Horario = { inicio: Date; fim: Date };

/** Estados que ocupam lugar no horário (RN36): todos, menos o cancelado. */
export const ESTADOS_QUE_OCUPAM = ["confirmado", "concluido", "faltou", "pendente_registro"] as const;

/** Estados que contam no limite mensal (RN26, E67): o cancelado não conta. */
export const ESTADOS_DO_LIMITE = ["confirmado", "pendente_registro", "concluido", "faltou"] as const;

/** Origens que a equipe escolhe na Fase 1 (E67). */
export const ORIGENS_DA_EQUIPE = ["balcao", "telefone"] as const;
export type OrigemDaEquipe = (typeof ORIGENS_DA_EQUIPE)[number];

export const NOME_DA_ORIGEM: Record<OrigemDaEquipe | "site", string> = { balcao: "Balcão", telefone: "Telefone", site: "Site" };

/** Até quantas letras o motivo da exceção pode ter (proteção técnica, conferida também no banco). */
export const MOTIVO_EXCECAO_MAXIMO = 500;

const minutosDe = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
const horaDe = (minutos: number) => `${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`;

/** Dia da semana de um dia do calendário ("2030-03-04" → 1). 0 = domingo, como no ServicoHorario. */
export function diaDaSemana(dia: string): number {
  return new Date(`${dia}T12:00:00Z`).getUTCDay();
}

/** Hoje no calendário da Bahia ("2030-03-01"). */
export const hojeNaBahia = (agora: Date) => bahiaEmCampos(agora).data;

/** Os 7 dias da semana (segunda a domingo) que contêm o dia. */
export function diasDaSemanaDe(dia: string): string[] {
  const deslocamento = (diaDaSemana(dia) + 6) % 7; // segunda = 0
  const segunda = somarDias(dia, -deslocamento);
  return Array.from({ length: 7 }, (_, i) => somarDias(segunda, i));
}

/**
 * A grade de horários de um dia (E67): as faixas daquele dia da semana, em passos da duração, e o último
 * horário cabe inteiro na faixa. Horário que já começou não aparece, nem dia além da antecedência (RN24).
 * As faixas são hora da Bahia; os horários saem em UTC.
 */
export function horariosDoDia({
  faixas,
  duracaoMin,
  dia,
  agora,
  antecedenciaDias,
}: {
  faixas: readonly FaixaDoDia[];
  duracaoMin: number;
  dia: string;
  agora: Date;
  antecedenciaDias: number;
}): Horario[] {
  const hoje = hojeNaBahia(agora);
  if (dia < hoje || dia > somarDias(hoje, antecedenciaDias)) return [];
  const semana = diaDaSemana(dia);
  const saida: Horario[] = [];
  for (const faixa of faixas.filter((f) => f.diaSemana === semana)) {
    const fim = minutosDe(faixa.fim);
    for (let t = minutosDe(faixa.inicio); t + duracaoMin <= fim; t += duracaoMin) {
      const inicio = bahiaParaUtc(dia, horaDe(t));
      if (!inicio || inicio.getTime() <= agora.getTime()) continue;
      saida.push({ inicio, fim: new Date(inicio.getTime() + duracaoMin * 60_000) });
    }
  }
  return saida.sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
}

/** O mês do calendário da Bahia de um atendimento, em UTC: [00h00 do dia 1, 00h00 do dia 1 seguinte) (RN26). */
export function mesDoAtendimento(inicio: Date): { inicio: Date; fim: Date } {
  const [ano, mes] = bahiaEmCampos(inicio).data.split("-").map(Number) as [number, number];
  const primeiro = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const seguinte = mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, "0")}-01`;
  return { inicio: bahiaParaUtc(primeiro, "00:00")!, fim: bahiaParaUtc(seguinte, "00:00")! };
}
