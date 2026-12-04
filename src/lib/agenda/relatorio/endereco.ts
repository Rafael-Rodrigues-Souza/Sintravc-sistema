import { LISTAS, type EscolhaDeServico, type ListaDoRelatorio } from "./tipos";
import { lerPeriodo, parametrosDoPeriodo, type Periodo } from "./periodo";

/**
 * O endereço da aba Relatórios (E69): `/painel/agenda/relatorios?periodo=…&servico=…&lista=…&pagina=…`.
 * Tudo o que a tela mostra está no endereço: dá para copiar o link, voltar e recarregar.
 */
export const CAMINHO_DOS_RELATORIOS = "/painel/agenda/relatorios";

export type PedidoDoRelatorio = { periodo: Periodo; servico?: EscolhaDeServico; lista: ListaDoRelatorio; pagina: number };

type Busca = Record<string, string | string[] | undefined>;
const um = (valor: string | string[] | undefined) => (Array.isArray(valor) ? valor[0] : valor);

/** Lê o pedido dos parâmetros da URL (o que não fizer sentido vira o padrão). */
export function lerPedido(busca: Busca, hoje: string): PedidoDoRelatorio {
  const lista = um(busca.lista);
  const pagina = Number(um(busca.pagina));
  const servico = um(busca.servico);
  return {
    periodo: lerPeriodo({ periodo: um(busca.periodo), ref: um(busca.ref), de: um(busca.de), ate: um(busca.ate) }, hoje),
    servico: servico || undefined,
    lista: (LISTAS as readonly string[]).includes(lista ?? "") ? (lista as ListaDoRelatorio) : "realizados",
    pagina: Number.isInteger(pagina) && pagina >= 1 && pagina <= 1000 ? pagina : 1,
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
