import { ANO_MINIMO, bahiaParaUtc } from "@/lib/datas";

/**
 * O período escolhido na tela (E69): Dia, Mês, Ano ou Personalizado, sempre em dias do calendário da Bahia.
 * Comum aos Relatórios e à Agenda (o componente EscolhaDoPeriodo): só o tipo, os limites e a montagem de cada
 * período. Sem banco e sem regra de nenhuma tela.
 */

export const TIPOS_DE_PERIODO = ["dia", "mes", "ano", "personalizado"] as const;
export type TipoDePeriodo = (typeof TIPOS_DE_PERIODO)[number];

/** `de` e `ate` são dias da Bahia ("2026-10-01"), os dois incluídos. */
export type Periodo = { tipo: TipoDePeriodo; de: string; ate: string };

/** Proteção técnica contra um período enorme digitado à mão (E69), não regra do sindicato. */
export const PERSONALIZADO_MAXIMO_DIAS = 366;

export const comDoisDigitos = (n: number) => String(n).padStart(2, "0");
/** "2026-10-05" → [2026, 10, 5]. */
export const anoMesDia = (dia: string) => dia.split("-").map(Number) as [number, number, number];
/** Último dia do mês (2026, 2 → 28). */
export const ultimoDiaDoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

/** Um dia de verdade ("2026-02-30" não), de ANO_MINIMO em diante (E69). */
export const ehDiaValido = (texto: string | undefined): texto is string =>
  !!texto && /^\d{4}-\d{2}-\d{2}$/.test(texto) && Number(texto.slice(0, 4)) >= ANO_MINIMO && bahiaParaUtc(texto, "00:00") !== null;

export const doDia = (dia: string): Periodo => ({ tipo: "dia", de: dia, ate: dia });

/** O mês inteiro (2026, 12 → "2026-12-01" a "2026-12-31"). */
export function doMes(ano: number, mes: number): Periodo {
  return { tipo: "mes", de: `${ano}-${comDoisDigitos(mes)}-01`, ate: `${ano}-${comDoisDigitos(mes)}-${comDoisDigitos(ultimoDiaDoMes(ano, mes))}` };
}

export const doAno = (ano: number): Periodo => ({ tipo: "ano", de: `${ano}-01-01`, ate: `${ano}-12-31` });
