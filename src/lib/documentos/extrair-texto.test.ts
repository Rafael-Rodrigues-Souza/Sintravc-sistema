import { describe, expect, it } from "vitest";

import { pdf, pdfAdulterado, pdfComTexto } from "@/testes/arquivos/gerar";
import { medindoParadas } from "@/testes/medindo-paradas";

import { extrairTextoDoPdf } from "./extrair-texto";

const LIMITES = { tempoMaximoMs: 20_000, paginasMaximas: 200 };

describe("extrairTextoDoPdf (P3, T08, E46)", () => {
  it("lê o texto de todas as páginas, na ordem", async () => {
    const bytes = await pdfComTexto(["Edital de convocação", "Assembleia geral extraordinária"]);
    const resultado = await extrairTextoDoPdf(bytes, LIMITES);
    expect(resultado.temTexto).toBe(true);
    expect(resultado.texto).toMatch(/Edital de convocação[\s\S]*Assembleia geral extraordinária/);
  });

  it("PDF só com imagem (escaneado) volta sem texto", async () => {
    expect(await extrairTextoDoPdf(await pdf(2), LIMITES)).toEqual({ texto: "", temTexto: false, motivo: "sem_texto" });
  });

  it("lê só até o teto de páginas", async () => {
    const bytes = await pdfComTexto(["primeira", "segunda", "terceira"]);
    const resultado = await extrairTextoDoPdf(bytes, { ...LIMITES, paginasMaximas: 2 });
    expect(resultado.texto).toContain("segunda");
    expect(resultado.texto).not.toContain("terceira");
  });

  it("PDF corrompido não derruba o envio: volta sem texto", async () => {
    const bytes = new TextEncoder().encode("%PDF-1.7\nisto não é um pdf de verdade");
    expect(await extrairTextoDoPdf(bytes, LIMITES)).toEqual({ texto: "", temTexto: false, motivo: "erro" });
  });

  it("passou do tempo máximo: desiste e volta sem texto", async () => {
    const resultado = await extrairTextoDoPdf(await pdfComTexto(["Edital"]), { ...LIMITES, tempoMaximoMs: 1 });
    expect(resultado).toEqual({ texto: "", temTexto: false, motivo: "tempo" });
  });

  it("PDF pequeno cuja página abre 128 MB: volta sem texto, e o site continua respondendo (E95)", async () => {
    const bytes = pdfAdulterado("pagina");
    const { resultado, maiorParada } = await medindoParadas(() => extrairTextoDoPdf(bytes, LIMITES));
    expect(resultado).toEqual({ texto: "", temTexto: false, motivo: "erro" });
    expect(maiorParada).toBeLessThan(500);
  }, 30_000);
});
