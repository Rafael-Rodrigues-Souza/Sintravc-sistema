/** Pequenas regras de texto da tela, puras (servidor e navegador). */

/** “1 rascunho parado”, “3 rascunhos parados”: o número com a palavra no singular ou no plural. */
export function contagem(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

/** O título dentro de uma frase (confirmações, rótulos): até 40 letras, com reticências. */
export function encurtar(texto: string, maximo = 40): string {
  return texto.length > maximo ? `${texto.slice(0, maximo - 1).trimEnd()}…` : texto;
}
