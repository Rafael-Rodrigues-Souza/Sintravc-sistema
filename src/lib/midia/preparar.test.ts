import exifr from "exifr";
import { strToU8, unzipSync, zipSync } from "fflate";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

import { heicDeExemplo, heicQueDeclara, imagem, jpgComGps, office, ole, openDocument, pdf, pdfAdulterado, svg, zipQueDeclara } from "@/testes/arquivos/gerar";
import { medindoParadas } from "@/testes/medindo-paradas";

import { ErroMidia } from "./erros";

import { prepararArquivo, type Limites } from "./preparar";

const limites: Limites = { tamanhoMaximoBytes: 10 * 1024 * 1024, ladoMaximoPx: 2400, jpgQualidade: 82 };

describe("prepararArquivo · imagens (RN15)", () => {
  it("CA-US27.1: converte o HEIC do iPhone para JPG, reduzido, sem GPS", async () => {
    const pronto = await prepararArquivo(
      { bytes: heicDeExemplo(), nome: "foto-assembleia.heic" },
      { ...limites, ladoMaximoPx: 1000 },
    );

    expect(pronto).toMatchObject({
      tipo: "imagem",
      mime: "image/jpeg",
      extensao: "jpg",
      nomeArquivo: "foto-assembleia.jpg",
      convertidoDe: "heic",
      largura: 1000,
      altura: 667,
    });
    const meta = await sharp(pronto.conteudo).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 1000, 667]);
    expect(pronto.bytes).toBe(pronto.conteudo.byteLength);
    expect(await exifr.gps(Buffer.from(pronto.conteudo))).toBeUndefined();
  });

  it("gira a foto do celular, reduz o lado maior a 2400 px e tira o GPS, mantendo o JPG", async () => {
    const original = await jpgComGps(4000, 3000);
    expect(await exifr.gps(Buffer.from(original))).toMatchObject({ latitude: -14.85 });

    const pronto = await prepararArquivo({ bytes: original, nome: "frota.jpeg" }, limites);

    // Orientation 6: a foto estava deitada; em pé fica 3000 × 4000 → reduzida para 1800 × 2400.
    expect(pronto).toMatchObject({ tipo: "imagem", mime: "image/jpeg", extensao: "jpg", largura: 1800, altura: 2400 });
    expect(pronto.nomeArquivo).toBe("frota.jpeg");
    expect(pronto.convertidoDe).toBeUndefined();
    expect(await exifr.gps(Buffer.from(pronto.conteudo))).toBeUndefined();
    expect((await sharp(pronto.conteudo).metadata()).orientation).toBeUndefined();
  });

  it.each([
    ["png", "image/png"],
    ["webp", "image/webp"],
  ] as const)("aceita %s e mantém o formato", async (formato, mime) => {
    const pronto = await prepararArquivo({ bytes: await imagem(formato, 300, 200), nome: `logo.${formato}` }, limites);
    expect(pronto).toMatchObject({ tipo: "imagem", mime, extensao: formato, largura: 300, altura: 200 });
  });

  it("o tipo vem dos bytes: um PNG chamado .jpg continua PNG", async () => {
    const pronto = await prepararArquivo({ bytes: await imagem("png"), nome: "foto.jpg" }, limites);
    expect(pronto.mime).toBe("image/png");
    expect(pronto.extensao).toBe("png");
  });
});

describe("prepararArquivo · cópias WebP para o site (E71)", () => {
  it.each([
    [2400, [480, 960, 1600, 2400]],
    [1200, [480, 960, 1200]],
    [300, [300]],
  ])("PNG de %i px ganha WebP nas larguras %j, na proporção", async (largura, esperadas) => {
    const pronto = await prepararArquivo({ bytes: await imagem("png", largura, largura / 2), nome: "foto.png" }, limites);

    expect(pronto.mime).toBe("image/png");
    expect(pronto.variantes!.map((v) => v.largura)).toEqual(esperadas);
    for (const variante of pronto.variantes!) {
      const meta = await sharp(variante.conteudo).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(["webp", variante.largura, variante.largura / 2]);
    }
  });

  it("se uma cópia falhar, avisa que não foi possível processar a imagem (sem falar em formato ou tamanho)", async () => {
    const webp = vi.spyOn(Object.getPrototypeOf(sharp()), "webp").mockImplementation(() => {
      throw new Error("libvips sem memória (simulado)");
    });
    try {
      const erro = await prepararArquivo({ bytes: await imagem("png", 1200, 600), nome: "foto.png" }, limites).catch((e) => e);
      expect(erro).toBeInstanceOf(ErroMidia);
      expect(erro).toMatchObject({ codigo: "processamento", message: "Não foi possível processar a imagem. Tente de novo ou envie outra imagem." });
    } finally {
      webp.mockRestore();
    }
  });

  it("a foto girada do celular sai girada também nas cópias, sem GPS", async () => {
    const pronto = await prepararArquivo({ bytes: await jpgComGps(4000, 3000), nome: "frota.jpg" }, limites);

    expect(pronto.variantes!.map((v) => v.largura)).toEqual([480, 960, 1600, 1800]);
    const maior = pronto.variantes!.at(-1)!.conteudo;
    expect(await sharp(maior).metadata()).toMatchObject({ width: 1800, height: 2400 });
    expect((await sharp(maior).metadata()).exif).toBeUndefined();
  });
});

describe("prepararArquivo · PDF e documentos (RF48, E39)", () => {
  it("aceita PDF e conta as páginas", async () => {
    const pronto = await prepararArquivo({ bytes: await pdf(3), nome: "edital-012-2026.pdf" }, limites);
    expect(pronto).toMatchObject({ tipo: "pdf", mime: "application/pdf", extensao: "pdf", paginas: 3 });
    expect(pronto.nomeArquivo).toBe("edital-012-2026.pdf");
    expect(pronto.largura).toBeUndefined();
    expect(pronto.variantes).toBeUndefined();
  });

  it.each([
    ["docx", () => office("docx"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ["xlsx", () => office("xlsx"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    ["odt", () => openDocument("odt"), "application/vnd.oasis.opendocument.text"],
    ["ods", () => openDocument("ods"), "application/vnd.oasis.opendocument.spreadsheet"],
  ] as const)("aceita %s como documento, sem conversão", async (extensao, gerar, mime) => {
    const bytes = gerar();
    const pronto = await prepararArquivo({ bytes, nome: `ata.${extensao}` }, limites);
    expect(pronto).toMatchObject({ tipo: "documento", mime, extensao });
    expect(pronto.conteudo).toEqual(bytes);
  });

  it.each(["odt", "ods"] as const)("aceita %s com as pastas de macro vazias (E95)", async (tipo) => {
    const vazia = new Uint8Array();
    const bytes = openDocument(tipo, { "Basic/": vazia, "Basic/Standard/": vazia, "Scripts/": vazia });
    expect(await prepararArquivo({ bytes, nome: `ata.${tipo}` }, limites)).toMatchObject({ tipo: "documento", extensao: tipo });
  });
});

describe("prepararArquivo · recusas", () => {
  const mensagemDeFormato =
    "Formato não aceito. Envie imagem (JPG, PNG, WebP ou HEIC), PDF ou documento (Word, Excel, LibreOffice) até 10 MB.";

  it.each([
    ["GIF", "convite-assembleia.gif", () => imagem("gif")],
    ["AVIF", "foto.avif", () => imagem("avif")],
    ["SVG (pode ter script)", "logo.svg", async () => svg()],
    ["Word com macro (.docm) renomeado para .docx", "ata.docx", async () => office("docm")],
    ["Excel com macro (.xlsm)", "planilha.xlsx", async () => office("xlsm")],
    ["DOCX com vbaProject.bin escondido", "ata.docx", async () => office("docx", { comMacro: true })],
    ["ODT com macro Basic", "ata.odt", async () => openDocument("odt", { "Basic/Standard/Module1.xml": strToU8("<x/>") })],
    ["ODS com macro Basic", "escala.ods", async () => openDocument("ods", { "Basic/Standard/Module1.xml": strToU8("<x/>") })],
    ["ODT com macro em Python", "ata.odt", async () => openDocument("odt", { "Scripts/python/macro.py": strToU8("x") })],
    ["Word/Excel antigo (.doc/.xls, OLE)", "ata.doc", async () => ole()],
    ["texto qualquer", "notas.txt", async () => new TextEncoder().encode("oi")],
  ])("recusa %s com a mensagem de formato", async (_caso, nome, gerar) => {
    const promessa = prepararArquivo({ bytes: await gerar(), nome }, limites);
    await expect(promessa).rejects.toBeInstanceOf(ErroMidia);
    await expect(promessa).rejects.toMatchObject({ codigo: "formato", message: mensagemDeFormato });
  });

  it("recusa arquivo acima do limite do Parametro (R7)", async () => {
    const bytes = await pdf(1);
    const promessa = prepararArquivo({ bytes, nome: "grande.pdf" }, { ...limites, tamanhoMaximoBytes: bytes.length - 1 });
    await expect(promessa).rejects.toMatchObject({ codigo: "tamanho" });
  });

  it("aceita arquivo com exatamente o limite", async () => {
    const bytes = await pdf(1);
    const pronto = await prepararArquivo({ bytes, nome: "certo.pdf" }, { ...limites, tamanhoMaximoBytes: bytes.length });
    expect(pronto.tipo).toBe("pdf");
  });
});

describe("prepararArquivo · arquivos adulterados (E89)", () => {
  it("HEIC pequeno que declara dimensões enormes: recusado com a mensagem, sem reservar a imagem", async () => {
    const antes = process.memoryUsage().arrayBuffers;
    const erro = await prepararArquivo({ bytes: heicQueDeclara(12_000, 12_000), nome: "foto.heic" }, limites).catch((e) => e);
    expect(erro).toMatchObject({
      codigo: "tamanho",
      message: "Esta foto é grande demais (mais de 65 megapixels). Diminua o tamanho dela e envie de novo.",
    });
    // Aberta, seriam 576 MB (12.000 × 12.000 × 4).
    expect(process.memoryUsage().arrayBuffers - antes).toBeLessThan(50 * 1024 * 1024);
  });

  it("HEIC de 48 MP passa pela conferência de pixels (o erro aqui é só porque a imagem por dentro é outra)", async () => {
    const erro = await prepararArquivo({ bytes: heicQueDeclara(8064, 6048), nome: "foto.heic" }, limites).catch((e) => e);
    expect(erro).toMatchObject({ codigo: "formato" });
  });

  const comItens = (quantidade: number) =>
    zipSync({
      ...unzipSync(office("docx")),
      ...Object.fromEntries(Array.from({ length: quantidade - 2 }, (_, i) => [`word/media/${i}.txt`, strToU8("")])),
    });

  it.each([
    ["quantidade que não cabe no arquivo (registro comum)", () => zipQueDeclara(office("docx"), 65_000)],
    ["quantidade que não cabe no arquivo (ZIP64)", () => zipQueDeclara(office("docx"), 20_000_000, { zip64: true })],
    ["zero itens, para esconder a macro", () => zipQueDeclara(office("docx", { comMacro: true }), 0)],
    ["itens de verdade, mas acima de 10.000", () => comItens(10_001)],
  ])("documento com %s: recusado na hora", async (_caso, gerar) => {
    const bytes = gerar();
    const inicio = performance.now();
    await expect(prepararArquivo({ bytes, nome: "ata.docx" }, limites)).rejects.toMatchObject({ codigo: "formato" });
    expect(performance.now() - inicio).toBeLessThan(1000);
  });

  it("documento com 10.000 itens, e com registro ZIP64 correto, continuam aceitos", async () => {
    for (const bytes of [comItens(10_000), zipQueDeclara(office("docx"), 2, { zip64: true })]) {
      expect((await prepararArquivo({ bytes, nome: "ata.docx" }, limites)).extensao).toBe("docx");
    }
  });

  it.each([
    ["abre 128 MB ao ser lido", "objetos"],
    ["tem páginas em número sem fim", "arvore"],
  ] as const)("PDF pequeno que %s: recusado no prazo, e o site continua respondendo (E95)", async (_caso, caso) => {
    const bytes = pdfAdulterado(caso);
    const { resultado, maiorParada } = await medindoParadas(() => prepararArquivo({ bytes, nome: "edital.pdf" }, limites).catch((e) => e));
    expect(resultado).toMatchObject({ codigo: "formato" });
    expect(maiorParada).toBeLessThan(500);
  }, 15_000);
});
