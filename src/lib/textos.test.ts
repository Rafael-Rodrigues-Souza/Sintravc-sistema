import { describe, expect, it } from "vitest";

import { contagem, encurtar } from "./textos";

describe("contagem", () => {
  it("usa o singular só com 1", () => {
    expect(contagem(1, "rascunho", "rascunhos")).toBe("1 rascunho");
    expect(contagem(0, "rascunho", "rascunhos")).toBe("0 rascunhos");
    expect(contagem(3, "não lida", "não lidas")).toBe("3 não lidas");
  });
});

describe("encurtar", () => {
  it("deixa o título curto como está e corta o longo em 40 letras com reticências", () => {
    expect(encurtar("Assembleia geral")).toBe("Assembleia geral");
    expect(encurtar("a".repeat(40))).toBe("a".repeat(40));
    expect(encurtar(`${"a".repeat(38)} bcd`)).toBe(`${"a".repeat(38)}…`);
    expect(encurtar("a".repeat(41))).toHaveLength(40);
  });
});
