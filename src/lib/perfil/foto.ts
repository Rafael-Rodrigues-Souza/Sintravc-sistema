import { randomBytes } from "node:crypto";

import { fileTypeFromBuffer } from "file-type";
import decodificarHeic from "heic-decode";
import sharp, { type Sharp } from "sharp";

/**
 * Foto de perfil da equipe (E78): só o painel vê, e só a própria pessoa. Fica no armazenamento em
 * `perfil/<pessoa>-<aleatório>.webp` e sai só pela rota `/api/equipe/foto/<pessoa>-<aleatório>.webp`.
 */

/** Até 5 MB. Limite técnico, fora do Parametro (E78, E71). */
export const FOTO_TAMANHO_MAXIMO_BYTES = 5 * 1024 * 1024;
/** Lado da foto gravada, em pixels: o avatar maior do painel tem 96 px, com folga para tela retina. */
export const FOTO_LADO_PX = 256;

const PREFIXO = "perfil/";
const ROTA = "/api/equipe/foto/";

/** Erro esperado do perfil. A mensagem vai para a tela; `campo` diz onde mostrar no formulário. */
export class ErroPerfil extends Error {
  constructor(
    mensagem: string,
    readonly campo: "nome" | "foto" | "geral" = "geral",
  ) {
    super(mensagem);
    this.name = "ErroPerfil";
  }
}

const MENSAGEM_FOTO = "Envie uma foto em JPG, PNG, WebP ou HEIC de até 5 MB.";

/**
 * Confere e prepara a foto: o formato vem dos bytes, a orientação do celular é aplicada, o centro é
 * cortado no quadrado e sai um WebP de 256 × 256 sem metadados (o EXIF pode ter a localização).
 */
export async function prepararFoto(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.byteLength > FOTO_TAMANHO_MAXIMO_BYTES) throw new ErroPerfil(MENSAGEM_FOTO, "foto");
  const ext = (await fileTypeFromBuffer(bytes))?.ext;

  let imagem: Sharp;
  if (ext === "jpg" || ext === "png" || ext === "webp") {
    imagem = sharp(bytes, { failOn: "error" }).rotate();
  } else if (ext === "heic") {
    // A mesma decodificação da Mídia: o sharp do npm não abre o HEIC do iPhone.
    const heic = await decodificarHeic({ buffer: bytes }).catch(() => {
      throw new ErroPerfil(MENSAGEM_FOTO, "foto");
    });
    imagem = sharp(Buffer.from(heic.data.buffer, heic.data.byteOffset, heic.data.byteLength), {
      raw: { width: heic.width, height: heic.height, channels: 4 },
    }).removeAlpha();
  } else {
    throw new ErroPerfil(MENSAGEM_FOTO, "foto");
  }

  try {
    // Sem withMetadata(): o sharp não copia EXIF, GPS nem a orientação para a saída.
    const saida = await imagem.resize(FOTO_LADO_PX, FOTO_LADO_PX, { fit: "cover", position: "centre" }).webp({ quality: 82 }).toBuffer();
    return new Uint8Array(saida);
  } catch {
    throw new ErroPerfil(MENSAGEM_FOTO, "foto");
  }
}

/** Chave nova a cada troca: o endereço muda, então a foto nova aparece na hora, apesar do cache. */
export function novaChaveDaFoto(pessoaId: string): string {
  return `${PREFIXO}${pessoaId}-${randomBytes(8).toString("hex")}.webp`;
}

/** Endereço da foto no painel, ou null sem foto. */
export function enderecoDaFoto(chave: string | null | undefined): string | null {
  return chave?.startsWith(PREFIXO) ? `${ROTA}${chave.slice(PREFIXO.length)}` : null;
}

/** A chave de um nome de arquivo pedido à rota, ou null se o nome não tem o formato da foto. */
export function chaveDoArquivoDaFoto(arquivo: string): string | null {
  return /^[0-9a-f-]{36}-[0-9a-f]{16}\.webp$/.test(arquivo) ? `${PREFIXO}${arquivo}` : null;
}
