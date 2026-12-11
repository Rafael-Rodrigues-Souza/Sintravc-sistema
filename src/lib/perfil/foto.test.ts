import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { heicDeExemplo, imagem, jpgComGps, pdf, svg } from "@/testes/arquivos/gerar";

import { FOTO_LADO_PX, FOTO_TAMANHO_MAXIMO_BYTES, prepararFoto } from "./foto";

/**
 * Foto "de celular em pé": gravada deitada (400 × 200, metade esquerda vermelha e direita azul) com
 * EXIF Orientation 6, que manda girar 90° no sentido horário. Em pé, o vermelho fica em cima.
 */
async function fotoEmPe(): Promise<Uint8Array> {
  const vermelho = await sharp({ create: { width: 200, height: 200, channels: 3, background: "#f00" } }).png().toBuffer();
  const buffer = await sharp({ create: { width: 400, height: 200, channels: 3, background: "#00f" } })
    .composite([{ input: vermelho, left: 0, top: 0 }])
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  return new Uint8Array(buffer);
}

async function corEm(webp: Uint8Array, x: number, y: number) {
  const { data, info } = await sharp(webp).raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return { r: data[i]!, g: data[i + 1]!, b: data[i + 2]! };
}

describe("prepararFoto (E78)", () => {
  it("foto de celular em pé sai em pé, quadrada, 256 × 256, em WebP", async () => {
    const foto = await prepararFoto(await fotoEmPe());

    const meta = await sharp(foto).metadata();
    expect(meta).toMatchObject({ format: "webp", width: FOTO_LADO_PX, height: FOTO_LADO_PX });
    expect((await corEm(foto, 128, 20)).r).toBeGreaterThan(200); // vermelho em cima
    expect((await corEm(foto, 128, 236)).b).toBeGreaterThan(200); // azul embaixo
  });

  it("não guarda os metadados: sem EXIF, sem GPS e sem orientação", async () => {
    const foto = await prepararFoto(await jpgComGps(1200, 900));
    const meta = await sharp(foto).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });

  it("aceita PNG, WebP e o HEIC do iPhone", async () => {
    for (const bytes of [await imagem("png"), await imagem("webp"), heicDeExemplo()]) {
      const meta = await sharp(await prepararFoto(bytes)).metadata();
      expect(meta).toMatchObject({ format: "webp", width: FOTO_LADO_PX, height: FOTO_LADO_PX });
    }
  });

  it("recusa o que não é foto (GIF, SVG, PDF) e o que passa de 5 MB", async () => {
    const mensagem = "Envie uma foto em JPG, PNG, WebP ou HEIC de até 5 MB.";
    for (const bytes of [await imagem("gif"), svg(), await pdf(1)]) {
      await expect(prepararFoto(bytes)).rejects.toMatchObject({ campo: "foto", message: mensagem });
    }
    await expect(prepararFoto(new Uint8Array(FOTO_TAMANHO_MAXIMO_BYTES + 1))).rejects.toMatchObject({ campo: "foto", message: mensagem });
  });
});
