import { describe, expect, it } from "vitest";

import { mensagemAparelhoTrocado } from "./modelos";

describe("M15 · Aparelho das duas etapas trocado (E98)", () => {
  it("diz quando e onde, e o que fazer na hora se não foi a pessoa, com o link", async () => {
    const mensagem = await mensagemAparelhoTrocado("carlos@sintravc.org.br", {
      email: "carlos@sintravc.org.br",
      quando: "03/11/2026 · 09h20",
      onde: "Navegador Chrome · Windows",
      urlSite: "http://localhost:3000",
    });

    expect(mensagem.assunto).toBe("O aparelho das duas etapas da sua conta foi trocado");
    const texto = mensagem.texto.replace(/\s+/g, " ");
    expect(texto).toContain("03/11/2026 · 09h20");
    expect(texto).toContain("Navegador Chrome · Windows");
    expect(texto).toContain(
      "Não foi você? Peça agora uma nova senha em “Esqueci minha senha”: isso encerra todas as sessões abertas. Depois, fale com um administrador do painel para refazer as duas etapas.",
    );
    expect(mensagem.html).toContain('href="http://localhost:3000/painel/entrar/esqueci"');
  });
});
