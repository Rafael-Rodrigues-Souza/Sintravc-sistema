import { describe, expect, it } from "vitest";

import { horaNaBahia } from "@/lib/datas";
import { naBahia } from "@/testes/datas";

import { bloqueioCobre, diaCurto, diaDaSemana, diaPorExtenso, diasDaSemanaDe, horaDaGrade, horaFalada, horariosDoDia, mesDoAtendimento } from "./regras";

// 2030-03-04 é uma segunda-feira.
const SEG = "2030-03-04";
const faixas = [
  { diaSemana: 1, inicio: "08:00", fim: "10:00" },
  { diaSemana: 1, inicio: "14:00", fim: "15:10" },
  { diaSemana: 3, inicio: "08:00", fim: "12:00" },
];
const base = { faixas, duracaoMin: 30, antecedenciaDias: 30 };
const horas = (lista: { inicio: Date }[]) => lista.map((h) => horaNaBahia(h.inicio));

describe("horariosDoDia (E67)", () => {
  it("passos da duração dentro de cada faixa do dia da semana; o último cabe inteiro", () => {
    const lista = horariosDoDia({ ...base, dia: SEG, agora: naBahia("2030-03-01", "09:00") });
    expect(horas(lista)).toEqual(["08h00", "08h30", "09h00", "09h30", "14h00", "14h30"]);
    expect(lista[0]!.inicio.toISOString()).toBe("2030-03-04T11:00:00.000Z");
    expect(lista[0]!.fim.toISOString()).toBe("2030-03-04T11:30:00.000Z");
  });

  it("dia sem faixa não tem horário", () => {
    expect(horariosDoDia({ ...base, dia: "2030-03-05", agora: naBahia("2030-03-01") })).toEqual([]);
  });

  it("horário que já passou (ou começa agora) não aparece", () => {
    expect(horas(horariosDoDia({ ...base, dia: SEG, agora: naBahia(SEG, "09:00") }))).toEqual(["09h30", "14h00", "14h30"]);
  });

  it("até a antecedência máxima (RN24): o 30º dia entra, o 31º não", () => {
    const agora = naBahia("2030-02-02", "10:00");
    expect(horariosDoDia({ ...base, dia: SEG, agora, antecedenciaDias: 30 })).toHaveLength(6);
    expect(horariosDoDia({ ...base, dia: SEG, agora, antecedenciaDias: 29 })).toEqual([]);
  });

  it("dia que já passou não tem horário", () => {
    expect(horariosDoDia({ ...base, dia: SEG, agora: naBahia("2030-03-05") })).toEqual([]);
  });
});

describe("mesDoAtendimento (RN26)", () => {
  it("o mês do calendário da Bahia, em UTC: começa 00h00 do dia 1 e termina 00h00 do dia 1 seguinte", () => {
    // 31/03 às 22h na Bahia já é 01/04 em UTC, mas conta no mês de março.
    const { inicio, fim } = mesDoAtendimento(naBahia("2030-03-31", "22:00"));
    expect(inicio.toISOString()).toBe("2030-03-01T03:00:00.000Z");
    expect(fim.toISOString()).toBe("2030-04-01T03:00:00.000Z");
  });

  it("dezembro vira o ano", () => {
    expect(mesDoAtendimento(naBahia("2030-12-15")).fim.toISOString()).toBe("2031-01-01T03:00:00.000Z");
  });
});

describe("dias", () => {
  it("diaDaSemana: 0 = domingo", () => {
    expect(diaDaSemana(SEG)).toBe(1);
    expect(diaDaSemana("2030-03-03")).toBe(0);
  });

  it("diasDaSemanaDe: de segunda a domingo, com o dia no meio", () => {
    expect(diasDaSemanaDe("2030-03-06")).toEqual(["2030-03-04", "2030-03-05", "2030-03-06", "2030-03-07", "2030-03-08", "2030-03-09", "2030-03-10"]);
    expect(diasDaSemanaDe("2030-03-10")[0]).toBe("2030-03-04");
  });
});

describe("textos de data", () => {
  it("por extenso, curto e a hora da grade na Bahia", () => {
    expect(diaPorExtenso("2026-10-28")).toBe("Quarta-feira, 28 de outubro");
    expect(diaCurto("2026-10-28")).toBe("Qua, 28/10");
    expect(horaDaGrade("2030-03-04T11:00:00.000Z")).toBe("08:00");
    expect(horaFalada("2030-03-04T12:30:00.000Z")).toBe("09h30");
  });
});

describe("bloqueioCobre (RN35, E68)", () => {
  const h = (hora: string, min = 30) => {
    const inicio = naBahia("2030-03-04", hora);
    return { inicio, fim: new Date(inicio.getTime() + min * 60_000) };
  };
  const diaInteiro = { de: "2030-03-04", ate: "2030-03-05", diaInteiro: true, faixaInicio: null, faixaFim: null };
  const faixa = { de: "2030-03-04", ate: "2030-03-04", diaInteiro: false, faixaInicio: "09:00:00", faixaFim: "10:00:00" };

  it("dia inteiro cobre todo horário do período, no calendário da Bahia", () => {
    expect(bloqueioCobre(diaInteiro, h("08:00"))).toBe(true);
    expect(bloqueioCobre(diaInteiro, h("23:30"))).toBe(true);
    expect(bloqueioCobre({ ...diaInteiro, de: "2030-03-05" }, h("23:30"))).toBe(false);
  });

  it("faixa cobre o horário que encosta nela, e só esse", () => {
    expect(bloqueioCobre(faixa, h("08:30"))).toBe(false); // termina às 9h
    expect(bloqueioCobre(faixa, h("08:45"))).toBe(true); // 08h45–09h15
    expect(bloqueioCobre(faixa, h("09:30"))).toBe(true);
    expect(bloqueioCobre(faixa, h("10:00"))).toBe(false);
  });
});
