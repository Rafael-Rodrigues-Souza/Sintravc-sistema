import { describe, expect, it } from "vitest";

import { esquemaFiltroAgenda, filtroDoValor, servicoNoFiltro, valorDoFiltro, type FiltroAgenda } from "./filtro";

const ID = "01a236ea-72d6-7ea3-a453-b5827dc22edd";

describe("filtro da agenda (RN21, E67)", () => {
  it("vai e volta pelo valor do seletor", () => {
    for (const filtro of [{ tipo: "meus" }, { tipo: "todos" }, { tipo: "servico", servicoId: ID }] satisfies FiltroAgenda[]) {
      expect(filtroDoValor(valorDoFiltro(filtro))).toEqual(filtro);
    }
  });

  it("meus mostra os seus, todos mostra tudo, um serviço mostra só ele", () => {
    const meu = { id: ID, meu: true };
    const deOutro = { id: "outro", meu: false };
    expect([meu, deOutro].filter((s) => servicoNoFiltro({ tipo: "meus" }, s))).toEqual([meu]);
    expect([meu, deOutro].filter((s) => servicoNoFiltro({ tipo: "todos" }, s))).toEqual([meu, deOutro]);
    expect([meu, deOutro].filter((s) => servicoNoFiltro({ tipo: "servico", servicoId: "outro" }, s))).toEqual([deOutro]);
  });

  it("recusa o formato antigo e lixo (o salvo volta ao padrão do perfil)", () => {
    expect(esquemaFiltroAgenda.safeParse({ servico: "meus" }).success).toBe(false);
    expect(esquemaFiltroAgenda.safeParse({ tipo: "servico", servicoId: "x" }).success).toBe(false);
    expect(esquemaFiltroAgenda.safeParse(null).success).toBe(false);
  });
});
