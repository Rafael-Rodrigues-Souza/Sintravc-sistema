import { bahiaEmCampos, bahiaParaUtc, somarDias } from "@/lib/datas";

/**
 * Regras puras da agenda (E67): a grade de horários de um dia, o mês do limite e os estados que contam.
 * Sem banco: as contagens estão em contagens.ts.
 */

export type FaixaDoDia = { diaSemana: number; inicio: string; fim: string };
export type Horario = { inicio: Date; fim: Date };

/** O resultado da presença: a ação é “Atendido · Faltou” e o estado, Concluído ou Faltou (E18, E68). */
export const RESULTADOS_DA_PRESENCA = ["concluido", "faltou"] as const;
export type ResultadoDaPresenca = (typeof RESULTADOS_DA_PRESENCA)[number];

/** Como a tela e o histórico chamam cada resultado. */
export const NOME_DO_RESULTADO: Record<ResultadoDaPresenca, string> = { concluido: "Atendido", faltou: "Faltou" };

export const ehResultadoDaPresenca = (estado: string): estado is ResultadoDaPresenca => (RESULTADOS_DA_PRESENCA as readonly string[]).includes(estado);

/** O outro resultado, para Corrigir presença. */
export const outroResultado = (resultado: ResultadoDaPresenca): ResultadoDaPresenca => (resultado === "concluido" ? "faltou" : "concluido");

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
 * A grade completa de um dia (E67): as faixas daquele dia da semana, em passos da duração, e o último
 * horário cabe inteiro na faixa. Mostra também os horários que já passaram (a agenda do dia).
 * As faixas são hora da Bahia; os horários saem em UTC.
 */
export function gradeDoDia({ faixas, duracaoMin, dia }: { faixas: readonly FaixaDoDia[]; duracaoMin: number; dia: string }): Horario[] {
  const semana = diaDaSemana(dia);
  const saida: Horario[] = [];
  for (const faixa of faixas.filter((f) => f.diaSemana === semana)) {
    const fim = minutosDe(faixa.fim);
    for (let t = minutosDe(faixa.inicio); t + duracaoMin <= fim; t += duracaoMin) {
      const inicio = bahiaParaUtc(dia, horaDe(t));
      if (inicio) saida.push({ inicio, fim: new Date(inicio.getTime() + duracaoMin * 60_000) });
    }
  }
  return saida.sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
}

/** Se o dia ainda aceita agendamento: de hoje até a antecedência máxima (RN24). */
export function diaAceitaAgendamento(dia: string, agora: Date, antecedenciaDias: number): boolean {
  const hoje = hojeNaBahia(agora);
  return dia >= hoje && dia <= somarDias(hoje, antecedenciaDias);
}

/**
 * Os horários que ainda dá para marcar num dia (E67): a grade do dia, sem o que já começou e sem dia além
 * da antecedência (RN24). A lotação (RN36) é conferida por quem conta os agendamentos.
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
  if (!diaAceitaAgendamento(dia, agora, antecedenciaDias)) return [];
  return gradeDoDia({ faixas, duracaoMin, dia }).filter((h) => h.inicio.getTime() > agora.getTime());
}

/** Um bloqueio de horário como as regras precisam (E68): dias da Bahia e, fora do dia inteiro, a faixa de horas. */
export type PeriodoBloqueado = { de: string; ate: string; diaInteiro: boolean; faixaInicio: string | null; faixaFim: string | null };

/**
 * Se o bloqueio cobre o horário (RN35, E68): o dia do horário, na Bahia, está entre `de` e `ate`, e no bloqueio
 * por faixa o horário encosta na faixa (começa antes do fim da faixa e termina depois do início).
 */
export function bloqueioCobre(bloqueio: PeriodoBloqueado, horario: Horario): boolean {
  const { data, hora } = bahiaEmCampos(horario.inicio);
  if (data < bloqueio.de || data > bloqueio.ate) return false;
  if (bloqueio.diaInteiro) return true;
  if (!bloqueio.faixaInicio || !bloqueio.faixaFim) return false;
  const inicio = minutosDe(hora);
  const fim = inicio + Math.round((horario.fim.getTime() - horario.inicio.getTime()) / 60_000);
  return inicio < minutosDe(bloqueio.faixaFim) && fim > minutosDe(bloqueio.faixaInicio);
}

/** O mês do calendário da Bahia de um atendimento, em UTC: [00h00 do dia 1, 00h00 do dia 1 seguinte) (RN26). */
export function mesDoAtendimento(inicio: Date): { inicio: Date; fim: Date } {
  const [ano, mes] = bahiaEmCampos(inicio).data.split("-").map(Number) as [number, number];
  const primeiro = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const seguinte = mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, "0")}-01`;
  return { inicio: bahiaParaUtc(primeiro, "00:00")!, fim: bahiaParaUtc(seguinte, "00:00")! };
}

const DIAS_DA_SEMANA = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "Quarta-feira, 28 de outubro" (Figma 190:25249). */
export function diaPorExtenso(dia: string): string {
  const [, mes, d] = dia.split("-").map(Number) as [number, number, number];
  return `${DIAS_DA_SEMANA[diaDaSemana(dia)]}, ${d} de ${MESES[mes - 1]}`;
}

/** "Qua, 28/10" (Figma M 191:26309). */
export function diaCurto(dia: string): string {
  const [, mes, d] = dia.split("-");
  return `${DIAS_DA_SEMANA[diaDaSemana(dia)]!.slice(0, 3)}, ${d}/${mes}`;
}

/** "08:00": a hora de um instante no relógio da Bahia, como na grade do Figma. */
export const horaDaGrade = (instante: string | Date) => bahiaEmCampos(new Date(instante)).hora;

/** "08h00", para o leitor de tela e as frases. */
export const horaFalada = (instante: string | Date) => horaDaGrade(instante).replace(":", "h");
