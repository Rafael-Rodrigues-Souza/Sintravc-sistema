/**
 * Forma única de um endereço do site antigo (E75). A mesma função roda na importação do CSV e no
 * proxy, para "/notícias/ação" digitado no arquivo bater com "/not%C3%ADcias/a%C3%A7%C3%A3o" pedido
 * pelo navegador. Puro: sem banco.
 *
 * Fica com o caminho e a consulta (?p=123), sem domínio e sem a barra do fim. Maiúsculas ficam
 * como estão, porque alguns sites antigos diferenciam. Devolve null quando não dá para ler.
 */
export function normalizarOrigem(entrada: string): string | null {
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
  let caminho = url.pathname;
  try {
    // Decodifica e codifica de novo: %c3%a7, %C3%A7 e "ç" viram a mesma coisa.
    caminho = encodeURI(decodeURI(caminho));
  } catch {
    // "%E0%A4%A" incompleto: fica como o navegador mandou.
  }
  if (caminho.length > 1) caminho = caminho.replace(/\/+$/, "");
  return caminho + url.search;
}

/** O destino só pode ser um caminho deste site ("/x"), nunca outro domínio ("//x", "https://"). */
export function ehCaminhoInterno(destino: string): boolean {
  return /^\/(?![/\\])/.test(destino);
}

/** Origens que pertencem ao site novo e nunca são redirecionadas (E75). */
const PREFIXOS_DO_SITE_NOVO = ["/painel", "/api", "/_next"];

/**
 * A origem é a Home ou começa numa área do sistema novo (painel, API, arquivos do Next).
 * "/?p=123" não é a Home: é o endereço típico de post do site antigo e pode ser redirecionado.
 */
export function ehAreaDoSiteNovo(origem: string): boolean {
  const caminho = origem.split("?")[0]!;
  return origem === "/" || PREFIXOS_DO_SITE_NOVO.some((p) => caminho === p || caminho.startsWith(`${p}/`));
}
