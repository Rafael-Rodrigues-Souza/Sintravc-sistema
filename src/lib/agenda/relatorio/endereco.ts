import { LISTAS, type EscolhaDeServico, type ListaDoRelatorio } from "./tipos";
import { type Periodo } from "@/lib/periodo";

import { lerPeriodo, parametrosDoPeriodo } from "./periodo";

/**
 * O endereço da aba Relatórios (E69): `/painel/agenda/relatorios?periodo=…&servico=…&lista=…&pagina=…`.
 * Tudo o que a tela mostra está no endereço: dá para copiar o link, voltar e recarregar.
 */
export const CAMINHO_DOS_RELATORIOS = "/painel/agenda/relatorios";

/** Proteção técnica contra um “Ver mais” sem fim digitado no endereço (E69): 1000 páginas de 20. */
const PAGINA_MAXIMA = 1000;

export type PedidoDoRelatorio = { periodo: Periodo; servico?: EscolhaDeServico; lista: ListaDoRelatorio; pagina: number };

/** O que muda de um endereço para outro (período, serviço, lista ou página); o resto continua como está. */
export type MudancaNoEndereco = Partial<PedidoDoRelatorio>;

type Busca = Record<string, string | string[] | undefined>;
/** O primeiro valor de um parâmetro que veio repetido na URL. */
const primeiroValor = (valor: string | string[] | undefined) => (Array.isArray(valor) ? valor[0] : valor);

/** Lê o pedido dos parâmetros da URL (o que não fizer sentido vira o padrão). */
export function lerPedido(busca: Busca, hoje: string): PedidoDoRelatorio {
  const lista = primeiroValor(busca.lista);
  const pagina = Number(primeiroValor(busca.pagina));
  const servico = primeiroValor(busca.servico);
  return {
    periodo: lerPeriodo({ periodo: primeiroValor(busca.periodo), ref: primeiroValor(busca.ref), de: primeiroValor(busca.de), ate: primeiroValor(busca.ate) }, hoje),
    servico: servico || undefined,
    lista: (LISTAS as readonly string[]).includes(lista ?? "") ? (lista as ListaDoRelatorio) : "realizados",
    pagina: Number.isInteger(pagina) && pagina >= 1 && pagina <= PAGINA_MAXIMA ? pagina : 1,
  };
}

/** O endereço de um pedido. A lista padrão (Realizados) e a primeira página não vão para a URL. */
export function enderecoDoRelatorio(pedido: Partial<PedidoDoRelatorio> & { periodo: Periodo }): string {
  const consulta = new URLSearchParams(parametrosDoPeriodo(pedido.periodo));
  if (pedido.servico) consulta.set("servico", pedido.servico);
  if (pedido.lista && pedido.lista !== "realizados") consulta.set("lista", pedido.lista);
  if (pedido.pagina && pedido.pagina > 1) consulta.set("pagina", String(pedido.pagina));
  return `${CAMINHO_DOS_RELATORIOS}?${consulta}`;
}

/** Se o caminho pedido (com a busca) é a aba Relatórios; devolve a busca lida, para a conferência do layout. */
export function buscaDosRelatorios(caminhoComBusca: string): Busca | null {
  const url = new URL(caminhoComBusca, "http://x");
  if (url.pathname.replace(/\/+$/, "") !== CAMINHO_DOS_RELATORIOS) return null;
  return Object.fromEntries(url.searchParams);
}
