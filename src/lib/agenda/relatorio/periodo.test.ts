import { describe, expect, it } from "vitest";

import {
  agrupamentoDoGrafico,
  chavesDoGrafico,
  comparacaoDoPeriodo,
  incluiHoje,
  intervaloUtc,
  lerPeriodo,
  parametrosDoPeriodo,
  periodoVizinho,
  referenciaDoPeriodo,
  rotuloDoPeriodo,
  trechoPorExtenso,
} from "./periodo";

const HOJE = "2026-12-04";

describe("lerPeriodo (E69)", () => {
  it("ano antes de 2000 vira o padrão do tipo em todos os tipos (E69: o ano aceito começa em 2000)", () => {
    const mesDeHoje = { tipo: "mes", de: "2026-12-01", ate: "2026-12-31" };
    expect(lerPeriodo({ periodo: "dia", ref: "1990-05-03" }, "2026-12-04")).toEqual({ tipo: "dia", de: "2026-12-04", ate: "2026-12-04" });
    expect(lerPeriodo({ periodo: "mes", ref: "1990-05" }, "2026-12-04")).toEqual(mesDeHoje);
    expect(lerPeriodo({ periodo: "ano", ref: "1999" }, "2026-12-04")).toEqual({ tipo: "ano", de: "2026-01-01", ate: "2026-12-31" });
    expect(lerPeriodo({ periodo: "personalizado", de: "1999-12-20", ate: "2000-01-10" }, "2026-12-04")).toEqual(mesDeHoje);
    expect(lerPeriodo({ periodo: "dia", ref: "2000-01-01" }, "2026-12-04")).toEqual({ tipo: "dia", de: "2000-01-01", ate: "2000-01-01" });
  });

  it("sem nada, o mês de hoje", () => {
    expect(lerPeriodo({}, HOJE)).toEqual({ tipo: "mes", de: "2026-12-01", ate: "2026-12-31" });
  });

  it("dia, mês, ano e personalizado pela URL", () => {
    expect(lerPeriodo({ periodo: "dia", ref: "2026-10-28" }, HOJE)).toEqual({ tipo: "dia", de: "2026-10-28", ate: "2026-10-28" });
    expect(lerPeriodo({ periodo: "mes", ref: "2026-02" }, HOJE)).toEqual({ tipo: "mes", de: "2026-02-01", ate: "2026-02-28" });
    expect(lerPeriodo({ periodo: "mes", ref: "2028-02" }, HOJE)).toEqual({ tipo: "mes", de: "2028-02-01", ate: "2028-02-29" });
    expect(lerPeriodo({ periodo: "ano", ref: "2025" }, HOJE)).toEqual({ tipo: "ano", de: "2025-01-01", ate: "2025-12-31" });
    expect(lerPeriodo({ periodo: "personalizado", de: "2026-10-01", ate: "2026-10-15" }, HOJE)).toEqual({
      tipo: "personalizado",
      de: "2026-10-01",
      ate: "2026-10-15",
    });
  });

  it("o que não faz sentido vira o padrão; o personalizado invertido é desvirado e o longo, cortado", () => {
    expect(lerPeriodo({ periodo: "mes", ref: "2026-13" }, HOJE).de).toBe("2026-12-01");
    expect(lerPeriodo({ periodo: "dia", ref: "2026-02-30" }, HOJE).de).toBe(HOJE);
    expect(lerPeriodo({ periodo: "semana" }, HOJE).tipo).toBe("mes");
    expect(lerPeriodo({ periodo: "personalizado", de: "2026-10-15", ate: "2026-10-01" }, HOJE)).toMatchObject({ de: "2026-10-01", ate: "2026-10-15" });
    expect(lerPeriodo({ periodo: "personalizado", de: "2024-01-01", ate: "2026-12-31" }, HOJE)).toMatchObject({ de: "2024-01-01", ate: "2024-12-31" });
  });

  it("referenciaDoPeriodo: o período no nome do arquivo", () => {
    expect(referenciaDoPeriodo({ tipo: "dia", de: "2026-11-05", ate: "2026-11-05" })).toBe("2026-11-05");
    expect(referenciaDoPeriodo({ tipo: "mes", de: "2026-11-01", ate: "2026-11-30" })).toBe("2026-11");
    expect(referenciaDoPeriodo({ tipo: "ano", de: "2026-01-01", ate: "2026-12-31" })).toBe("2026");
    expect(referenciaDoPeriodo({ tipo: "personalizado", de: "2026-11-01", ate: "2026-11-20" })).toBe("2026-11-01-a-2026-11-20");
  });

  it("parametrosDoPeriodo é o contrário de lerPeriodo", () => {
    for (const p of [
      { periodo: "dia", ref: "2026-10-28" },
      { periodo: "mes", ref: "2026-10" },
      { periodo: "ano", ref: "2026" },
      { periodo: "personalizado", de: "2026-10-01", ate: "2026-10-15" },
    ]) {
      expect(parametrosDoPeriodo(lerPeriodo(p, HOJE))).toEqual(p);
    }
  });
});

describe("vizinho, intervalo e rótulos", () => {
  it("as setas andam um dia, um mês, um ano ou o tamanho do personalizado", () => {
    expect(periodoVizinho({ tipo: "dia", de: "2026-12-31", ate: "2026-12-31" }, 1).de).toBe("2027-01-01");
    expect(periodoVizinho({ tipo: "mes", de: "2026-01-01", ate: "2026-01-31" }, -1)).toEqual({ tipo: "mes", de: "2025-12-01", ate: "2025-12-31" });
    expect(periodoVizinho({ tipo: "ano", de: "2026-01-01", ate: "2026-12-31" }, 1).de).toBe("2027-01-01");
    expect(periodoVizinho({ tipo: "personalizado", de: "2026-10-01", ate: "2026-10-10" }, 1)).toMatchObject({ de: "2026-10-11", ate: "2026-10-20" });
  });

  it("o intervalo em UTC vai da meia-noite da Bahia até a meia-noite do dia seguinte ao fim", () => {
    expect(intervaloUtc({ de: "2026-10-01", ate: "2026-10-31" })).toEqual({
      inicio: new Date("2026-10-01T03:00:00Z"),
      fim: new Date("2026-11-01T03:00:00Z"),
    });
  });

  it("rótulos por extenso", () => {
    expect(rotuloDoPeriodo({ tipo: "mes", de: "2026-10-01", ate: "2026-10-31" })).toBe("Outubro de 2026");
    expect(rotuloDoPeriodo({ tipo: "ano", de: "2026-01-01", ate: "2026-12-31" })).toBe("2026");
    expect(rotuloDoPeriodo({ tipo: "dia", de: "2026-10-28", ate: "2026-10-28" })).toBe("28 de outubro de 2026");
    expect(rotuloDoPeriodo({ tipo: "personalizado", de: "2026-10-01", ate: "2026-10-15" })).toBe("1 a 15 de outubro de 2026");
    expect(trechoPorExtenso("2026-09-28", "2026-10-04")).toBe("28 de setembro a 4 de outubro");
    expect(trechoPorExtenso("2025-12-20", "2026-01-04")).toBe("20 de dezembro de 2025 a 4 de janeiro de 2026");
  });

  it("incluiHoje", () => {
    expect(incluiHoje({ tipo: "mes", de: "2026-12-01", ate: "2026-12-31" }, HOJE)).toBe(true);
    expect(incluiHoje({ tipo: "mes", de: "2026-11-01", ate: "2026-11-30" }, HOJE)).toBe(false);
  });
});

describe("comparacaoDoPeriodo (E69)", () => {
  it("período terminado: o período anterior inteiro", () => {
    expect(comparacaoDoPeriodo({ tipo: "mes", de: "2026-10-01", ate: "2026-10-31" }, HOJE)).toEqual({
      de: "2026-09-01",
      ate: "2026-09-30",
      rotulo: "setembro",
    });
    expect(comparacaoDoPeriodo({ tipo: "ano", de: "2025-01-01", ate: "2025-12-31" }, HOJE)).toMatchObject({ de: "2024-01-01", ate: "2024-12-31", rotulo: "2024" });
    expect(comparacaoDoPeriodo({ tipo: "dia", de: "2026-10-28", ate: "2026-10-28" }, HOJE)).toMatchObject({ de: "2026-10-27", rotulo: "27 de outubro" });
    expect(comparacaoDoPeriodo({ tipo: "personalizado", de: "2026-10-11", ate: "2026-10-20" }, HOJE)).toMatchObject({
      de: "2026-10-01",
      ate: "2026-10-10",
      rotulo: "1 a 10 de outubro",
    });
  });

  it("janeiro compara com dezembro do ano anterior, com o ano no texto", () => {
    expect(comparacaoDoPeriodo({ tipo: "mes", de: "2026-01-01", ate: "2026-01-31" }, HOJE)?.rotulo).toBe("dezembro de 2025");
  });

  it("mês em andamento: o mesmo número de dias desde o começo do mês anterior", () => {
    expect(comparacaoDoPeriodo({ tipo: "mes", de: "2026-12-01", ate: "2026-12-31" }, HOJE)).toEqual({
      de: "2026-11-01",
      ate: "2026-11-04",
      rotulo: "1 a 4 de novembro",
    });
  });

  it("no dia 31, o trecho para no último dia do mês anterior", () => {
    expect(comparacaoDoPeriodo({ tipo: "mes", de: "2026-03-01", ate: "2026-03-31" }, "2026-03-31")).toMatchObject({ de: "2026-02-01", ate: "2026-02-28" });
  });

  it("ano em andamento: o mesmo trecho do ano anterior, com o ano no texto", () => {
    expect(comparacaoDoPeriodo({ tipo: "ano", de: "2026-01-01", ate: "2026-12-31" }, HOJE)).toEqual({
      de: "2025-01-01",
      ate: "2025-12-04",
      rotulo: "1 de janeiro a 4 de dezembro de 2025",
    });
  });

  it("ano em andamento num ano bissexto: a mesma data do ano anterior, não o mesmo número de dias", () => {
    expect(comparacaoDoPeriodo({ tipo: "ano", de: "2028-01-01", ate: "2028-12-31" }, "2028-12-04")).toMatchObject({ de: "2027-01-01", ate: "2027-12-04" });
    expect(comparacaoDoPeriodo({ tipo: "ano", de: "2029-01-01", ate: "2029-12-31" }, "2029-12-04")).toMatchObject({ de: "2028-01-01", ate: "2028-12-04" });
  });

  it("em 29/02, o ano anterior vai até 28/02", () => {
    expect(comparacaoDoPeriodo({ tipo: "ano", de: "2028-01-01", ate: "2028-12-31" }, "2028-02-29")).toMatchObject({ de: "2027-01-01", ate: "2027-02-28" });
  });

  it("personalizado em andamento: os dias já passados, logo antes do período", () => {
    expect(comparacaoDoPeriodo({ tipo: "personalizado", de: "2026-12-01", ate: "2026-12-10" }, HOJE)).toMatchObject({
      de: "2026-11-21",
      ate: "2026-11-24",
    });
  });

  it("período todo no futuro não tem comparação", () => {
    expect(comparacaoDoPeriodo({ tipo: "mes", de: "2027-01-01", ate: "2027-01-31" }, HOJE)).toBeNull();
  });
});

describe("gráfico", () => {
  it("por dia no mês, por mês no ano e no personalizado longo, sem gráfico no dia", () => {
    expect(agrupamentoDoGrafico({ tipo: "mes", de: "2026-10-01", ate: "2026-10-31" })).toBe("dia");
    expect(agrupamentoDoGrafico({ tipo: "ano", de: "2026-01-01", ate: "2026-12-31" })).toBe("mes");
    expect(agrupamentoDoGrafico({ tipo: "personalizado", de: "2026-01-01", ate: "2026-04-30" })).toBe("mes");
    expect(agrupamentoDoGrafico({ tipo: "dia", de: "2026-10-28", ate: "2026-10-28" })).toBeNull();
  });

  it("as chaves cobrem o período inteiro", () => {
    expect(chavesDoGrafico({ tipo: "mes", de: "2026-02-01", ate: "2026-02-28" })).toHaveLength(28);
    expect(chavesDoGrafico({ tipo: "personalizado", de: "2025-11-15", ate: "2026-02-10" })).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });
});
