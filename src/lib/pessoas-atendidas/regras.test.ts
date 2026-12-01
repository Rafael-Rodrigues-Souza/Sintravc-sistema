import { describe, expect, it } from "vitest";

import { celularEmTexto, conferirPessoa, escaparLike, nomeParaBusca, type CamposPessoa } from "./regras";

const titular: CamposPessoa = { nome: "  José   Carlos ", celular: "(77) 98888-1234", empresa: " Viação ", matricula: "", titularId: null, parentesco: "" };

describe("nomeParaBusca", () => {
  it("tira acento, põe em minúsculas e junta os espaços", () => {
    expect(nomeParaBusca("  JOSÉ  Conceição  ")).toBe("jose conceicao");
  });
});

describe("celularEmTexto", () => {
  it("celular com 11 dígitos e fixo com 10", () => {
    expect(celularEmTexto("77988881234")).toBe("(77) 98888-1234");
    expect(celularEmTexto("7734210000")).toBe("(77) 3421-0000");
    expect(celularEmTexto(null)).toBe("");
  });
});

describe("conferirPessoa (E67)", () => {
  it("titular: limpa os textos, guarda só os dígitos e a matrícula vazia vira null", () => {
    expect(conferirPessoa(titular)).toEqual({
      ok: true,
      dados: { nome: "José Carlos", celular: "77988881234", empresa: "Viação", matricula: null, titularId: null, parentesco: null },
    });
  });

  it("titular sem celular, com celular curto ou sem empresa", () => {
    expect(conferirPessoa({ ...titular, celular: "" })).toMatchObject({ ok: false, campo: "celular" });
    expect(conferirPessoa({ ...titular, celular: "98888-12" })).toMatchObject({ ok: false, campo: "celular" });
    expect(conferirPessoa({ ...titular, empresa: "" })).toMatchObject({ ok: false, campo: "empresa" });
    expect(conferirPessoa({ ...titular, nome: "   " })).toMatchObject({ ok: false, campo: "nome" });
  });

  it("dependente: parentesco obrigatório; celular opcional; empresa e matrícula não ficam", () => {
    const dep = { ...titular, titularId: "01a232ef-44bf-7732-92c7-8abf62bae12c", celular: "", parentesco: "Filho", matricula: "X1" };
    expect(conferirPessoa(dep)).toMatchObject({ ok: true, dados: { celular: null, empresa: null, matricula: null, parentesco: "Filho" } });
    expect(conferirPessoa({ ...dep, parentesco: "" })).toMatchObject({ ok: false, campo: "parentesco" });
  });

  it("texto acima do limite é recusado com o campo", () => {
    expect(conferirPessoa({ ...titular, nome: "a".repeat(121) })).toMatchObject({ ok: false, campo: "nome" });
  });
});

describe("escaparLike", () => {
  it("%, _ e \\ deixam de ser coringas", () => {
    expect(escaparLike("50%_a\\b")).toBe("50\\%\\_a\\\\b");
  });
});
