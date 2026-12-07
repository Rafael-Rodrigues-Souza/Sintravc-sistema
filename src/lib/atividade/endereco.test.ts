import { describe, expect, it } from "vitest";

import { enderecoDaAtividade, lerFiltros } from "./endereco";

const HOJE = "2026-12-06";

describe("endereço da Atividade (E73)", () => {
  it("sem nada, abre nos últimos 7 dias e o endereço fica limpo", () => {
    const filtros = lerFiltros({}, HOJE);
    expect(filtros.periodo).toEqual({ tipo: "personalizado", de: "2026-11-30", ate: "2026-12-06" });
    expect(enderecoDaAtividade(filtros, HOJE)).toBe("/painel/atividade");
  });

  it("vai e volta com todos os filtros", () => {
    const busca = { area: "agenda", acao: "agendamento.criar", pessoa: "sistema", servico: "s1", atendida: "p1", periodo: "mes", ref: "2026-10" };
    const filtros = lerFiltros(busca, HOJE);
    expect(filtros).toMatchObject({ area: "agenda", acao: "agendamento.criar", pessoa: "sistema", servico: "s1", atendida: "p1" });
    expect(filtros.periodo).toEqual({ tipo: "mes", de: "2026-10-01", ate: "2026-10-31" });
    expect(lerFiltros(Object.fromEntries(new URL(enderecoDaAtividade(filtros, HOJE), "http://x").searchParams), HOJE)).toEqual(filtros);
  });

  it("ação sem área não vale", () => {
    expect(lerFiltros({ acao: "noticia.publicar" }, HOJE).acao).toBeUndefined();
  });
});
