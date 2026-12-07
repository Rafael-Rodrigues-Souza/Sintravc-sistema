/** Textos de data da Visão geral e das notificações, no horário da Bahia (RNF06). Puro. */
import { dataCurtaNaBahia, diaNaBahia, FUSO, horaNaBahia } from "@/lib/datas";

/** “Bom dia” até 11h59, “Boa tarde” até 17h59, “Boa noite” depois. */
export function saudacao(agora: Date): string {
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", hourCycle: "h23", timeZone: FUSO }).format(agora));
  if (hora >= 5 && hora < 12) return "Bom dia";
  if (hora >= 12 && hora < 18) return "Boa tarde";
  return "Boa noite";
}

/** “Quarta-feira, 28 de outubro”. */
export function diaPorExtenso(agora: Date): string {
  const texto = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: FUSO }).format(agora);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** “Hoje, 10h42”, “Ontem, 16h20” ou “20 out 2026, 14h10”. */
export function quandoRelativo(data: Date, agora: Date): string {
  return `${diaRelativo(data, agora)}, ${horaNaBahia(data)}`;
}

/** “Hoje”, “Ontem” ou “20 out 2026”: o nome do grupo de cada dia. */
export function diaRelativo(data: Date, agora: Date): string {
  const dias = diaNaBahia(agora) - diaNaBahia(data);
  if (dias === 0) return "Hoje";
  if (dias === 1) return "Ontem";
  if (dias === -1) return "Amanhã";
  return dataCurtaNaBahia(data);
}

/** O quadradinho das Próximas publicações: { dia: "24", mes: "out" }. */
export function diaEMes(data: Date): { dia: string; mes: string } {
  const partes = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: FUSO }).formatToParts(data);
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value.replace(".", "") ?? "";
  return { dia: valor("day"), mes: valor("month") };
}

/** “Hoje · 16h00”, “Amanhã · 08h00” ou “Seg · 08h00”. */
export function quandoCurto(data: Date, agora: Date): string {
  const dias = diaNaBahia(data) - diaNaBahia(agora);
  const dia =
    dias === 0
      ? "Hoje"
      : dias === 1
        ? "Amanhã"
        : new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: FUSO }).format(data).replace(".", "").replace(/^./, (c) => c.toUpperCase());
  return `${dia} · ${horaNaBahia(data)}`;
}
