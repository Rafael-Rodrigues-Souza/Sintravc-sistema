import { DIGITOS_TOTP } from "./opcoes-totp";

/**
 * Código de recuperação como a pessoa digitou → formato guardado (XXXXX-XXXXX, só maiúsculas; E37).
 * Aceita minúsculas, espaços e qualquer traço (o celular troca "-" por "–"). Sem 10 caracteres,
 * devolve vazio: a tela pede o código de novo, sem gastar uma tentativa.
 */
export function normalizarCodigoRecuperacao(digitado: string): string {
  const bruto = digitado.toUpperCase().replace(/[\s\p{Pd}]/gu, "");
  if (!/^[A-Z0-9]{10}$/.test(bruto)) return "";
  return `${bruto.slice(0, 5)}-${bruto.slice(5)}`;
}

/** Mensagem do código do aplicativo errado, no convite e na reativação das duas etapas (E37, E41). */
export const ERRO_CODIGO_DO_APP =
  "Código incorreto. Confira se o relógio do celular está certo e digite o código que aparece agora.";

/**
 * O código do aplicativo como a pessoa digitou → só os números. Sem a quantidade certa, devolve a
 * mensagem para pedir de novo, sem gastar uma tentativa.
 */
export function lerCodigoDoApp(digitado: string): { codigo: string } | { erro: string } {
  const codigo = digitado.replace(/\D/g, "");
  if (codigo.length !== DIGITOS_TOTP) return { erro: `Digite os ${DIGITOS_TOTP} números que aparecem no aplicativo.` };
  return { codigo };
}
