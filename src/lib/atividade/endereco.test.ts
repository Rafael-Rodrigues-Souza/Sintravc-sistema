import { describe, expect, it } from "vitest";

import { enderecoDaAtividade, lerFiltros, periodoDoPedido } from "./endereco";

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

describe("período mandado pelo Ver mais (E73)", () => {
  it("aceita o período da tela até 366 dias e recusa o resto", () => {
    expect(periodoDoPedido({ tipo: "personalizado", de: "2026-11-30", ate: "2026-12-06" })).toEqual({ tipo: "personalizado", de: "2026-11-30", ate: "2026-12-06" });
    expect(periodoDoPedido({ tipo: "ano", de: "2028-01-01", ate: "2028-12-31" })).not.toBeNull();
    expect(periodoDoPedido({ tipo: "personalizado", de: "2026-01-01", ate: "2027-01-02" })).toBeNull();
    expect(periodoDoPedido({ tipo: "personalizado", de: "2026-12-06", ate: "2026-12-01" })).toBeNull();
    expect(periodoDoPedido({ tipo: "semana", de: "2026-12-01", ate: "2026-12-06" })).toBeNull();
    expect(periodoDoPedido({ tipo: "dia", de: "2026-02-30", ate: "2026-02-30" })).toBeNull();
    expect(periodoDoPedido("2026-12-01")).toBeNull();
  });
});
