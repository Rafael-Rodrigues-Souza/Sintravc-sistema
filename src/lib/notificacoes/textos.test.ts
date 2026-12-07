import { describe, expect, it } from "vitest";

import { linkSeguro, tituloDaNotificacao } from "./textos";

describe("linkSeguro (E74)", () => {
  it.each(["/painel/conteudos/noticia/123", "/painel/midia?filtro=sem_alt", "/painel/beneficios?parceiro=abc"])("segue %s", (link) => {
    expect(linkSeguro(link)).toBe(link);
  });

  it.each([
    "https://exemplo.com/painel/x",
    "//exemplo.com/painel/",
    "/painelx",
    "/painel",
    "javascript:alert(1)",
    "/",
    "",
    null,
    undefined,
    "/painel/../api/saude",
    "/painel/\\exemplo.com",
  ])("não segue %s", (link) => {
    expect(linkSeguro(link)).toBeNull();
  });
});

describe("tituloDaNotificacao", () => {
  it("tem título para os tipos conhecidos e um genérico para o resto", () => {
    expect(tituloDaNotificacao("visao_geral.vigencia")).toBe("Documento perto do fim da vigência");
    expect(tituloDaNotificacao("tipo.novo")).toBe("Aviso do painel");
  });
});
