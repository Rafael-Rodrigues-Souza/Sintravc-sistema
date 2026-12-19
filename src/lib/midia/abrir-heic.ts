import decodificarHeic from "heic-decode";
import sharp, { type Sharp } from "sharp";

import { ErroMidia } from "./erros";

/** Proteção técnica, fora do Parametro (E71, E89): aceita as fotos de 48 MP; aberta, a maior ocupa 260 MB. */
const HEIC_MEGAPIXELS_MAXIMOS = 65;

/**
 * Abre o HEIC para o sharp, que não lê o formato (E39). Vale para a Mídia e a foto de perfil. A `heic-decode`
 * reserva largura × altura × 4 bytes conforme o que o arquivo declara: as dimensões são conferidas antes (E89).
 * Lança ErroMidia ("tamanho") acima do limite; outro erro é arquivo que não abre.
 */
export async function abrirHeic(bytes: Uint8Array): Promise<Sharp> {
  const imagens = await decodificarHeic.all({ buffer: bytes }); // só lê as dimensões
  try {
    const principal = imagens[0]!;
    if (principal.width * principal.height > HEIC_MEGAPIXELS_MAXIMOS * 1_000_000) {
      throw new ErroMidia(
        "tamanho",
        `Esta foto é grande demais (mais de ${HEIC_MEGAPIXELS_MAXIMOS} megapixels). Diminua o tamanho dela e envie de novo.`,
      );
    }
    const { width, height, data } = await principal.decode();
    return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width, height, channels: 4 } }).removeAlpha();
  } finally {
    imagens.dispose();
  }
}
