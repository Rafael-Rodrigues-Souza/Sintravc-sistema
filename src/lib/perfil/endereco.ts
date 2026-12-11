import { randomBytes } from "node:crypto";

/** Onde fica a foto de perfil (E78): `perfil/<pessoa>-<aleatório>.webp`, servida só pela rota do painel. */
const PREFIXO = "perfil/";
const ROTA = "/api/equipe/foto/";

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
