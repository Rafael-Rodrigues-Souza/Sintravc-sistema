import { describe, expect, it } from "vitest";

import { ehMarcador } from "./marcador";

describe("ehMarcador", () => {
  it("reconhece o texto pendente entre colchetes, com espaços e quebras de linha", () => {
    expect(ehMarcador("[CEP a definir pelo sindicato]")).toBe(true);
    expect(ehMarcador("  [Horário\na definir]  ")).toBe(true);
  });

  it("não confunde texto real com marcador", () => {
    expect(ehMarcador("Segunda a sexta, das 8h às 17h")).toBe(false);
    expect(ehMarcador("[Sede] Rua Principal")).toBe(false);
    expect(ehMarcador("")).toBe(false);
  });
});
