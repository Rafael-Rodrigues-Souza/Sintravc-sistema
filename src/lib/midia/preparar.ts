import { unzipSync } from "fflate";
import { fileTypeFromBuffer } from "file-type";
import sharp, { type Sharp } from "sharp";

import { contarPaginasDoPdf } from "@/lib/arquivos/ler-pdf";

import { abrirHeic } from "./abrir-heic";
import { ErroMidia, erroDeFormato, erroDeProcessamento, erroDeTamanho } from "./erros";

/** Valores do Parametro (midia.*), passados por quem chama. */
export type Limites = { tamanhoMaximoBytes: number; ladoMaximoPx: number; jpgQualidade: number };

export type TipoMidia = "imagem" | "pdf" | "documento";

/** Arquivo pronto para ir ao armazenamento: o tipo e o conteúdo vêm sempre dos bytes, nunca do navegador. */
export type ArquivoPreparado = {
  tipo: TipoMidia;
  mime: string;
  extensao: string;
  nomeArquivo: string;
  conteudo: Uint8Array;
  bytes: number;
  largura?: number;
  altura?: number;
  paginas?: number;
  convertidoDe?: "heic";
  /** Cópias WebP menores para o site (E71), da menor para a maior. Só imagem. */
  variantes?: Variante[];
};

export type Variante = { largura: number; conteudo: Uint8Array };

/**
 * Larguras das cópias WebP que o site usa no srcset (E71). Proteção técnica, não regra do sindicato:
 * fica no código, e não na Parametro. Cada uma é limitada à largura da imagem, sem repetir.
 */
export const LARGURAS_DAS_VARIANTES = [480, 960, 1600, 2400] as const;

type Entrada = { bytes: Uint8Array; nome: string };

const IMAGENS = {
  jpg: { mime: "image/jpeg", gravar: (s: Sharp, l: Limites) => s.jpeg({ quality: l.jpgQualidade, mozjpeg: true }) },
  png: { mime: "image/png", gravar: (s: Sharp) => s.png() },
  webp: { mime: "image/webp", gravar: (s: Sharp, l: Limites) => s.webp({ quality: l.jpgQualidade }) },
} as const;

type FormatoImagem = keyof typeof IMAGENS;

/**
 * Confere e prepara um arquivo enviado para a Mídia (RN15, R7, E39).
 * O formato é detectado pelos bytes; a extensão e o tipo mandados pelo navegador não valem.
 * Lança ErroMidia ("formato" ou "tamanho") com a mensagem para a tela.
 */
export async function prepararArquivo(entrada: Entrada, limites: Limites): Promise<ArquivoPreparado> {
  if (entrada.bytes.byteLength > limites.tamanhoMaximoBytes) throw erroDeTamanho(limites.tamanhoMaximoBytes);

  const detectado = await fileTypeFromBuffer(entrada.bytes);
  const ext = detectado?.ext;

  if (ext === "jpg" || ext === "png" || ext === "webp") {
    return prepararImagem(sharp(entrada.bytes, { failOn: "error" }).rotate(), ext, entrada.nome, limites);
  }
  if (ext === "heic") {
    const pixels = await abrirHeic(entrada.bytes).catch((erro) => {
      throw erro instanceof ErroMidia ? erro : erroDeFormato(limites.tamanhoMaximoBytes);
    });
    const pronto = await prepararImagem(pixels, "jpg", trocarExtensao(entrada.nome, "jpg"), limites);
    return { ...pronto, convertidoDe: "heic" };
  }
  if (ext === "pdf") {
    const paginas = await contarPaginasDoPdf(entrada.bytes, TEMPO_DA_CONTAGEM_MS).catch(() => {
      throw erroDeFormato(limites.tamanhoMaximoBytes);
    });
    return arquivoSemConversao(entrada, "pdf", "application/pdf", "pdf", { paginas });
  }
  if (ext && ext in DOCUMENTOS && !temMacro(entrada.bytes)) {
    const extensao = ext as keyof typeof DOCUMENTOS;
    return arquivoSemConversao(entrada, "documento", DOCUMENTOS[extensao], extensao);
  }

  throw erroDeFormato(limites.tamanhoMaximoBytes);
}

/**
 * Documentos aceitos (E39). O file-type lê o [Content_Types].xml (Office) e o `mimetype` (LibreOffice),
 * então .docm, .xlsm e afins aparecem com a própria extensão e ficam de fora; .doc e .xls (OLE) também.
 */
const DOCUMENTOS = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
} as const;

/** Tempo para contar as páginas de um PDF. Proteção técnica, fora do Parametro (E71, E95). */
const TEMPO_DA_CONTAGEM_MS = 5_000;

/** Itens aceitos dentro de um documento (ZIP). Proteção técnica, fora do Parametro (E71, E89). */
const ZIP_ITENS_MAXIMOS = 10_000;
/** Cada item ocupa pelo menos isto na lista do ZIP: declarar mais itens do que cabem é arquivo adulterado. */
const ZIP_BYTES_POR_ITEM = 46;

/** Macro do Office (vbaProject.bin) ou do LibreOffice (um arquivo dentro de Basic/ ou Scripts/; a pasta vazia não conta, E95). */
const ARQUIVO_DE_MACRO = /(^|[\\/])(vbaProject\.bin|(Basic|Scripts)[\\/].*[^\\/])$/i;

/**
 * Macro escondida num arquivo com tipo de documento comum: olha os nomes de tudo o que está dentro do ZIP.
 * O unzipSync percorre a quantidade de itens que o arquivo declara (até bilhões, no ZIP64), sem conferir. Por
 * isso a contagem é feita aqui, item a item, e para no limite. Quem conta é a própria biblioteca: um leitor à
 * parte poderia discordar dela (E89).
 */
function temMacro(bytes: Uint8Array): boolean {
  const maximo = Math.min(ZIP_ITENS_MAXIMOS, Math.floor(bytes.byteLength / ZIP_BYTES_POR_ITEM));
  let itens = 0;
  let achou = false;
  try {
    unzipSync(bytes, {
      filter: (arquivo) => {
        if (++itens > maximo) throw new Error("itens demais no ZIP");
        if (ARQUIVO_DE_MACRO.test(arquivo.name)) achou = true;
        return false; // só olha os nomes, não descompacta nada
      },
    });
  } catch {
    return true;
  }
  return achou || itens === 0; // zero itens declarados esconderia a macro
}

function arquivoSemConversao(
  entrada: Entrada,
  tipo: TipoMidia,
  mime: string,
  extensao: string,
  extra: { paginas?: number } = {},
): ArquivoPreparado {
  return {
    tipo,
    mime,
    extensao,
    nomeArquivo: entrada.nome,
    conteudo: entrada.bytes,
    bytes: entrada.bytes.byteLength,
    ...extra,
  };
}

/** Reduz o lado maior, grava sem metadados (sem GPS) e já com a rotação aplicada. */
async function prepararImagem(
  imagem: Sharp,
  formato: FormatoImagem,
  nomeArquivo: string,
  limites: Limites,
): Promise<ArquivoPreparado> {
  const reduzida = imagem.resize({
    width: limites.ladoMaximoPx,
    height: limites.ladoMaximoPx,
    fit: "inside",
    withoutEnlargement: true,
  });
  const saida = await IMAGENS[formato]
    .gravar(reduzida, limites)
    .toBuffer({ resolveWithObject: true })
    .catch(() => {
      throw erroDeFormato(limites.tamanhoMaximoBytes);
    });
  const conteudo = new Uint8Array(saida.data);
  const larguras = [...new Set(LARGURAS_DAS_VARIANTES.map((l) => Math.min(l, saida.info.width)))];
  const variantes = await Promise.all(
    larguras.map(async (largura) => ({
      largura,
      conteudo: new Uint8Array(await imagem.clone().resize({ width: largura }).webp({ quality: limites.jpgQualidade }).toBuffer()),
    })),
  ).catch(() => {
    throw erroDeProcessamento();
  });
  return {
    tipo: "imagem",
    mime: IMAGENS[formato].mime,
    extensao: formato,
    nomeArquivo,
    conteudo,
    bytes: conteudo.byteLength,
    largura: saida.info.width,
    altura: saida.info.height,
    variantes,
  };
}

function trocarExtensao(nome: string, extensao: string) {
  return `${nome.replace(/\.[^./\\]+$/, "")}.${extensao}`;
}
