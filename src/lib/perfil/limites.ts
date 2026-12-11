/** Limites da foto de perfil, sem dependência do servidor: a tela também usa (E78). */

/** Até 5 MB. Limite técnico, fora do Parametro (E78, E71). */
export const FOTO_TAMANHO_MAXIMO_MB = 5;
export const FOTO_TAMANHO_MAXIMO_BYTES = FOTO_TAMANHO_MAXIMO_MB * 1024 * 1024;

/** A mesma frase para o arquivo grande demais e para o formato errado. */
export const MENSAGEM_FOTO = `Envie uma foto em JPG, PNG, WebP ou HEIC de até ${FOTO_TAMANHO_MAXIMO_MB} MB.`;
