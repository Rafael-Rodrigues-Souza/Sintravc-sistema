import { describe, expect, it } from "vitest";

import { mensagemDuasEtapasRedefinidas } from "./modelos";

describe("M05 · Duas etapas redefinidas (N6, E21)", () => {
  it("diz quem redefiniu, quando, o motivo e o que fazer no próximo acesso", async () => {
    const mensagem = await mensagemDuasEtapasRedefinidas("carlos@sintravc.org.br", {
      email: "carlos@sintravc.org.br",
      quem: "Mariana Souza (Administrador geral)",
      quando: "03/11/2026 · 09h20",
      motivo: "Celular perdido, informado pela própria pessoa",
      urlSite: "http://localhost:3000",
    });

    expect(mensagem.para).toBe("carlos@sintravc.org.br");
    expect(mensagem.assunto).toBe("A verificação em duas etapas da sua conta foi redefinida");
    expect(mensagem.texto).toContain("Mariana Souza (Administrador geral) redefiniu a verificação em duas etapas de carlos@sintravc.org.br");
    expect(mensagem.texto).toContain("03/11/2026 · 09h20");
    expect(mensagem.texto).toContain("Celular perdido, informado pela própria pessoa");
    expect(mensagem.texto).toContain("leia o novo QR code");
  });
});
