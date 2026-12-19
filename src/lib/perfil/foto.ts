import { fileTypeFromBuffer } from "file-type";
import sharp, { type Sharp } from "sharp";

import { abrirHeic } from "@/lib/midia/abrir-heic";
import { ErroMidia } from "@/lib/midia/erros";

import { FOTO_TAMANHO_MAXIMO_BYTES, MENSAGEM_FOTO } from "./limites";

/**
 * Foto de perfil da equipe (E78): só o painel vê, e só a própria pessoa. Fica no armazenamento em
 * `perfil/<pessoa>-<aleatório>.webp` e sai só pela rota `/api/equipe/foto/<pessoa>-<aleatório>.webp`.
 */

/** Lado da foto gravada, em pixels: o avatar maior do painel tem 96 px, com folga para tela retina. */
export const FOTO_LADO_PX = 256;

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
    // A mesma decodificação da Mídia: o sharp do npm não abre o HEIC do iPhone. O libheif já aplica
    // o giro da foto em pé (caixa irot), então aqui não há rotate() (foto.test.ts confere).
    imagem = await abrirHeic(bytes).catch((erro) => {
      throw new ErroPerfil(erro instanceof ErroMidia ? erro.message : MENSAGEM_FOTO, "foto");
    });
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
