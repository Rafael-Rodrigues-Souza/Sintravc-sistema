/**
 * Texto pendente (D5): começa com “[” e termina com “]”. Fica fora do `esquema.ts` porque o site usa no
 * navegador (menu do celular, página de erro), e o esquema traz o zod junto (#101, E87).
 */
export function ehMarcador(valor: string): boolean {
  return /^\[.*\]$/s.test(valor.trim());
}
