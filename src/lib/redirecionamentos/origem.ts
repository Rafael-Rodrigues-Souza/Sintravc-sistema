/**
 * Forma única de um endereço deste site ou do antigo (E75): caminho e consulta, sem domínio e sem a
 * barra do fim, com os acentos codificados como o navegador manda. A mesma função roda na
 * importação do CSV (origem e destino) e no proxy, para "/notícias/ação?busca=é" digitado no arquivo
 * bater com o pedido do navegador. Puro: sem banco.
 * Maiúsculas ficam como estão, porque alguns sites antigos diferenciam. Devolve null quando não dá para ler.
 */
export function normalizarCaminho(entrada: string): string | null {
  let texto = entrada.trim();
  if (!texto) return null;
  // "sintravc.org.br/x" sem esquema: o domínio não é parte do caminho.
  if (!texto.startsWith("/") && !/^https?:\/\//i.test(texto)) texto = `https://${texto}`;
  let url: URL;
  try {
    url = new URL(texto, "https://origem.invalid");
  } catch {
    return null;
  }
  let caminho = codificarIgual(url.pathname);
  if (caminho.length > 1) caminho = caminho.replace(/\/+$/, "");
  return caminho + codificarIgual(url.search);
}

/** Decodifica e codifica de novo: %c3%a7, %C3%A7 e "ç" viram a mesma coisa; "&", "=" e "%2F" ficam. */
function codificarIgual(parte: string): string {
  try {
    return encodeURI(decodeURI(parte));
  } catch {
    return parte; // "%E0%A4%A" incompleto: fica como o navegador mandou.
  }
}

/** O caminho sem a consulta: "/x?p=1" → "/x". */
export const caminhoSemConsulta = (endereco: string) => endereco.split("?")[0]!;

/** O destino só pode ser um caminho deste site ("/x"), nunca outro domínio ("//x", "https://"). */
export function ehCaminhoInterno(destino: string): boolean {
  return /^\/(?![/\\])/.test(destino);
}

/**
 * Caminhos do sistema novo que nunca são redirecionados (E75): o painel, a API, os arquivos do Next,
 * os do `public` (site/, marca/) e os ícones. A importação recusa origem aqui dentro, e o proxy não
 * procura redirecionamento para eles: uma lista só, para os dois nunca divergirem.
 */
export const PAINEL = "/painel";
export const CAMINHOS_DO_SITE_NOVO = [PAINEL, "/api", "/_next", "/site", "/marca", "/icon.png", "/apple-icon.png"];

/**
 * A origem é a Home ou cai num dos CAMINHOS_DO_SITE_NOVO.
 * "/?p=123" não é a Home: é o endereço típico de post do site antigo e pode ser redirecionado.
 */
export function ehAreaDoSiteNovo(origem: string): boolean {
  const caminho = caminhoSemConsulta(origem);
  return origem === "/" || CAMINHOS_DO_SITE_NOVO.some((p) => estaEm(caminho, p));
}

/** O caminho é a pasta ou fica dentro dela: "/painel" e "/painel/x" estão em "/painel"; "/painel-antigo", não. */
export const estaEm = (caminho: string, pasta: string) => caminho === pasta || caminho.startsWith(`${pasta}/`);
