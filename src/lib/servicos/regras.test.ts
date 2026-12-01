import { describe, expect, it } from "vitest";

import { conferirCampos, conferirFaixas, duracaoEmTexto, horaEmTexto, limiteEmTexto, resumoDosHorarios, type CamposServico } from "./regras";

const campos = (mais: Partial<CamposServico> = {}): CamposServico => ({
  nome: "Assessoria jurídica",
  descricao: "",
  icone: "Scale",
  duracaoMin: 30,
  capacidade: 1,
  limiteMensal: null,
  local: "",
  abertoNoSite: false,
  indisponivel: false,
  responsaveisIds: [],
  horarios: [],
  ...mais,
});

describe("conferirFaixas", () => {
  it("põe as faixas em ordem de segunda a domingo e pelo início", () => {
    const r = conferirFaixas([
      { diaSemana: 0, inicio: "08:00", fim: "10:00" },
      { diaSemana: 1, inicio: "14:00", fim: "17:00" },
      { diaSemana: 1, inicio: "08:00:00", fim: "12:00:00" },
    ]);
    expect(r).toEqual({
      ok: true,
      faixas: [
        { diaSemana: 1, inicio: "08:00", fim: "12:00" },
        { diaSemana: 1, inicio: "14:00", fim: "17:00" },
        { diaSemana: 0, inicio: "08:00", fim: "10:00" },
      ],
    });
  });

  it("aceita uma faixa que começa quando a outra termina", () => {
    expect(conferirFaixas([
      { diaSemana: 2, inicio: "08:00", fim: "12:00" },
      { diaSemana: 2, inicio: "12:00", fim: "13:00" },
    ]).ok).toBe(true);
  });

  it("recusa faixas que se sobrepõem no mesmo dia, com o campo do dia", () => {
    expect(conferirFaixas([
      { diaSemana: 3, inicio: "08:00", fim: "12:00" },
      { diaSemana: 3, inicio: "11:00", fim: "14:00" },
    ])).toEqual({ ok: false, mensagem: "Quarta: as faixas não podem se sobrepor.", campo: "horario-3" });
  });

  it("deixa a mesma hora em dias diferentes", () => {
    expect(conferirFaixas([
      { diaSemana: 3, inicio: "08:00", fim: "12:00" },
      { diaSemana: 4, inicio: "08:00", fim: "12:00" },
    ]).ok).toBe(true);
  });

  it("recusa fim igual ou antes do início", () => {
    expect(conferirFaixas([{ diaSemana: 5, inicio: "10:00", fim: "10:00" }])).toMatchObject({ ok: false, campo: "horario-5" });
    expect(conferirFaixas([{ diaSemana: 5, inicio: "10:00", fim: "09:00" }])).toMatchObject({ ok: false, campo: "horario-5" });
  });

  it("recusa hora vazia ou inválida e dia fora de 0 a 6", () => {
    expect(conferirFaixas([{ diaSemana: 1, inicio: "", fim: "10:00" }])).toMatchObject({ ok: false, campo: "horario-1" });
    expect(conferirFaixas([{ diaSemana: 1, inicio: "25:00", fim: "26:00" }])).toMatchObject({ ok: false });
    expect(conferirFaixas([{ diaSemana: 7, inicio: "08:00", fim: "10:00" }])).toMatchObject({ ok: false, campo: "horarios" });
  });
});

describe("conferirCampos", () => {
  it("normaliza: tira espaços, vazio vira null, responsáveis sem repetição", () => {
    const r = conferirCampos(campos({ nome: "  Jurídico  ", local: "  ", descricao: " Ajuda ", responsaveisIds: ["b", "a", "b"] }));
    expect(r).toMatchObject({ ok: true, dados: { nome: "Jurídico", local: null, descricao: "Ajuda", responsaveisIds: ["a", "b"] } });
  });

  it.each([
    [{ nome: " " }, "nome"],
    [{ nome: "x".repeat(81) }, "nome"],
    [{ descricao: "x".repeat(501) }, "descricao"],
    [{ icone: "Bomba" }, "icone"],
    [{ duracaoMin: null }, "duracaoMin"],
    [{ duracaoMin: 4 }, "duracaoMin"],
    [{ duracaoMin: 481 }, "duracaoMin"],
    [{ duracaoMin: 30.5 }, "duracaoMin"],
    [{ capacidade: 0 }, "capacidade"],
    [{ capacidade: 51 }, "capacidade"],
    [{ limiteMensal: 0 }, "limiteMensal"],
    [{ limiteMensal: 32 }, "limiteMensal"],
    [{ local: "x".repeat(121) }, "local"],
  ] as const)("recusa %o no campo %s", (mais, campo) => {
    expect(conferirCampos(campos(mais as Partial<CamposServico>))).toMatchObject({ ok: false, campo });
  });

  it("aceita os limites das faixas: 5 e 480 minutos, 1 e 50 ao mesmo tempo, 1 e 31 por mês", () => {
    expect(conferirCampos(campos({ duracaoMin: 5, capacidade: 50, limiteMensal: 31 })).ok).toBe(true);
    expect(conferirCampos(campos({ duracaoMin: 480, capacidade: 1, limiteMensal: 1 })).ok).toBe(true);
  });
});

describe("resumoDosHorarios", () => {
  const faixa = (diaSemana: number, inicio: string, fim: string) => ({ diaSemana, inicio, fim });
  const semana = (inicio: string, fim: string) => [1, 2, 3, 4, 5].map((d) => faixa(d, inicio, fim));

  it("junta os dias seguidos com as mesmas faixas", () => {
    expect(resumoDosHorarios([...semana("08:00", "12:00"), ...semana("14:00", "17:00")])).toEqual(["Seg a sex · 8h às 12h e 14h às 17h"]);
  });

  it("separa os dias com faixas diferentes e mostra os minutos", () => {
    expect(resumoDosHorarios([...semana("08:00", "12:00"), faixa(6, "08:30", "11:00")])).toEqual([
      "Seg a sex · 8h às 12h",
      "Sáb · 8h30 às 11h",
    ]);
  });

  it("dias saltados ficam listados; dois seguidos não viram intervalo", () => {
    expect(resumoDosHorarios([faixa(1, "08:00", "12:00"), faixa(3, "08:00", "12:00"), faixa(5, "08:00", "12:00")])).toEqual([
      "Seg, qua e sex · 8h às 12h",
    ]);
    expect(resumoDosHorarios([faixa(6, "08:00", "12:00"), faixa(0, "08:00", "12:00")])).toEqual(["Sáb e dom · 8h às 12h"]);
  });

  it("mistura sequência e dia solto", () => {
    expect(resumoDosHorarios([1, 2, 3, 5].map((d) => faixa(d, "14:00", "17:00")))).toEqual(["Seg a qua e sex · 14h às 17h"]);
  });

  it("três faixas no dia", () => {
    expect(resumoDosHorarios([faixa(2, "13:00", "14:00"), faixa(2, "08:00", "09:00"), faixa(2, "10:00", "11:00")])).toEqual([
      "Ter · 8h às 9h, 10h às 11h e 13h às 14h",
    ]);
  });

  it("sem faixas, nada", () => {
    expect(resumoDosHorarios([])).toEqual([]);
  });
});

describe("textos", () => {
  it("hora, duração e limite", () => {
    expect(horaEmTexto("08:00")).toBe("8h");
    expect(horaEmTexto("13:45")).toBe("13h45");
    expect(duracaoEmTexto(30)).toBe("30 min");
    expect(duracaoEmTexto(60)).toBe("1 h");
    expect(duracaoEmTexto(90)).toBe("1 h 30 min");
    expect(limiteEmTexto(null)).toBe("Sem limite");
    expect(limiteEmTexto(2)).toBe("2 por mês");
  });
});
