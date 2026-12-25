import { DeleteObjectCommand, GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client, type S3ClientConfig } from "@aws-sdk/client-s3";

import { lerEnvArmazenamento, type EnvArmazenamento } from "@/lib/env";

/** Configuração do cliente S3 a partir das variáveis de ambiente. Função pura, testada. */
export function configuracaoS3(env: EnvArmazenamento): S3ClientConfig {
  return {
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGIAO,
    forcePathStyle: env.S3_FORCAR_CAMINHO,
    credentials: {
      accessKeyId: env.S3_CHAVE_ACESSO,
      secretAccessKey: env.S3_CHAVE_SECRETA,
    },
  };
}

/** URL pública de um arquivo: base pública + chave, com cada parte da chave codificada. */
export function urlPublica(chave: string, env: Pick<EnvArmazenamento, "S3_URL_PUBLICA">) {
  const base = env.S3_URL_PUBLICA.replace(/\/+$/, "");
  const caminho = chave
    .replace(/^\/+/, "")
    .split("/")
    .map((parte) => encodeURIComponent(parte))
    .join("/");
  return `${base}/${caminho}`;
}

/**
 * Larguras das cópias WebP que o site usa no srcset (E71). Proteção técnica, não regra do sindicato:
 * fica no código, e não na Parametro. Cada uma é limitada à largura da imagem, sem repetir.
 */
export const LARGURAS_DAS_VARIANTES = [480, 960, 1600, 2400] as const;

/** Chave da cópia WebP de uma imagem da Mídia (E71): `midia/2026/12/<id>.png` → `midia/2026/12/<id>-960.webp`. */
export function chaveDaVariante(chave: string, largura: number) {
  return `${chave.replace(/\.[^./]+$/, "")}-${largura}.webp`;
}

/**
 * Endereços de uma imagem da Mídia no site (E71): a maior cópia WebP no `url` e todas no `srcSet`,
 * para o navegador baixar a do tamanho mostrado. Sem cópias (imagem antiga ou `null` de um left join), o original.
 */
export type ImagemDoSite = { url: string; srcSet?: string };

export function imagemDoSite(
  chave: string,
  variantes: readonly number[] | null,
  env: Pick<EnvArmazenamento, "S3_URL_PUBLICA"> = lerEnvArmazenamento(),
): ImagemDoSite {
  if (!variantes?.length) return { url: urlPublica(chave, env) };
  const urls = variantes.map((l) => `${urlPublica(chaveDaVariante(chave, l), env)} ${l}w`);
  return { url: urlPublica(chaveDaVariante(chave, Math.max(...variantes)), env), srcSet: urls.join(", ") };
}

let cliente: S3Client | undefined;

function obterCliente(env: EnvArmazenamento) {
  cliente ??= new S3Client(configuracaoS3(env));
  return cliente;
}

export type Arquivo = {
  chave: string;
  conteudo: Uint8Array | string;
  /** Content-Type gravado no objeto. Na Mídia, sempre o formato detectado pelos bytes (E39). */
  tipo: string;
  /** Com `attachment`, o navegador baixa o arquivo com este nome em vez de abri-lo no site (E39). */
  disposicao?: { tipo: "attachment" | "inline"; nome: string };
};

/** O que a Mídia precisa do armazenamento. A versão real é `armazenamentoS3`; os testes usam uma em memória. */
export type Armazenamento = {
  enviar(arquivo: Arquivo): Promise<{ chave: string; url: string }>;
  apagar(chave: string): Promise<void>;
  /** Lê o arquivo (ex.: o PDF do documento servido pelo painel, que confere a permissão). Null se não existe. */
  ler(chave: string): Promise<ReadableStream<Uint8Array> | null>;
};

/**
 * Content-Disposition com o nome em UTF-8 (RFC 6266/5987) e uma versão só ASCII para navegadores antigos.
 */
export function contentDisposition({ tipo, nome }: NonNullable<Arquivo["disposicao"]>): string {
  const ascii = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_");
  const utf8 = encodeURIComponent(nome).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${tipo}; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

/** Envia um arquivo para o bucket configurado e devolve a URL pública. */
export async function enviarArquivo({ chave, conteudo, tipo, disposicao }: Arquivo) {
  const env = lerEnvArmazenamento();
  await obterCliente(env).send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: chave,
      Body: conteudo,
      ContentType: tipo,
      ContentDisposition: disposicao ? contentDisposition(disposicao) : undefined,
    }),
  );
  return { chave, url: urlPublica(chave, env) };
}

/** Apaga um arquivo do bucket. Com o versionamento do bucket (D3), a versão anterior continua recuperável. */
export async function apagarArquivo(chave: string) {
  const env = lerEnvArmazenamento();
  await obterCliente(env).send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: chave }));
}

/** Lê um arquivo do bucket como fluxo, sem carregar tudo na memória. */
export async function lerArquivo(chave: string): Promise<ReadableStream<Uint8Array> | null> {
  const env = lerEnvArmazenamento();
  try {
    const resposta = await obterCliente(env).send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: chave }));
    return resposta.Body ? resposta.Body.transformToWebStream() : null;
  } catch (erro) {
    if (erro instanceof NoSuchKey) return null;
    throw erro;
  }
}

export const armazenamentoS3: Armazenamento = { enviar: enviarArquivo, apagar: apagarArquivo, ler: lerArquivo };
