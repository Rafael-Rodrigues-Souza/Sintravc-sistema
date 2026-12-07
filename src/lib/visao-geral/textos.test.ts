import { describe, expect, it } from "vitest";

import { naBahia } from "@/testes/datas";

import { diaEMes, diaPorExtenso, diaRelativo, quandoCurto, quandoRelativo, saudacao } from "./textos";

describe("textos da Visão geral (RNF06)", () => {
  it("saudação pela hora da Bahia", () => {
    expect(saudacao(naBahia("2026-10-28", "08:00"))).toBe("Bom dia");
    expect(saudacao(naBahia("2026-10-28", "12:00"))).toBe("Boa tarde");
    expect(saudacao(naBahia("2026-10-28", "18:00"))).toBe("Boa noite");
    expect(saudacao(naBahia("2026-10-28", "02:00"))).toBe("Boa noite");
  });

  it("dia por extenso e datas relativas", () => {
    const agora = naBahia("2026-10-28", "09:00");
    expect(diaPorExtenso(agora)).toBe("Quarta-feira, 28 de outubro");
    expect(quandoRelativo(naBahia("2026-10-28", "10:42"), agora)).toBe("Hoje, 10h42");
    expect(quandoRelativo(naBahia("2026-10-27", "23:59"), agora)).toBe("Ontem, 23h59");
    expect(diaRelativo(naBahia("2026-10-20", "14:10"), agora)).toBe("20 out 2026");
  });

  it("quadradinho e quando curto das próximas publicações", () => {
    const agora = naBahia("2026-10-24", "09:00");
    expect(diaEMes(naBahia("2026-10-24", "16:00"))).toEqual({ dia: "24", mes: "out" });
    expect(quandoCurto(naBahia("2026-10-24", "16:00"), agora)).toBe("Hoje · 16h00");
    expect(quandoCurto(naBahia("2026-10-25", "08:00"), agora)).toBe("Amanhã · 08h00");
    expect(quandoCurto(naBahia("2026-10-26", "08:00"), agora)).toBe("Seg · 08h00");
  });
});
