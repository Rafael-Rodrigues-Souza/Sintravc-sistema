/**
 * O que a tela dos Relatórios (no navegador) e o servidor compartilham (E69), sem banco.
 */

/** "todos", "meus" ou o id de um serviço. */
export type EscolhaDeServico = string;
export const ESCOLHA_TODOS = "todos";
export const ESCOLHA_MEUS = "meus";

/** A escolha padrão do seletor: o Atendimento abre nos seus serviços; o ADM geral e o ADM Atendimento, em todos. */
export const escolhaPadrao = (ehAtendimento: boolean): EscolhaDeServico => (ehAtendimento ? ESCOLHA_MEUS : ESCOLHA_TODOS);

export const LISTAS = ["realizados", "faltas", "cancelados"] as const;
export type ListaDoRelatorio = (typeof LISTAS)[number];
export const NOME_DA_LISTA: Record<ListaDoRelatorio, string> = { realizados: "Realizados", faltas: "Faltas", cancelados: "Cancelados" };

/** Linhas por página na Lista de atendimentos da tela (E69). O arquivo exportado leva todas. */
export const POR_PAGINA = 20;

export type NumerosDoServico = { realizados: number; faltas: number; canceladosEquipe: number; canceladosBloqueio: number; cancelados: number; pessoas: number };

/** Quantos atendimentos cada lista tem (as pílulas da tela e o total da página). */
export const contagemDasListas = (n: Pick<NumerosDoServico, "realizados" | "faltas" | "cancelados">): Record<ListaDoRelatorio, number> => ({
  realizados: n.realizados,
  faltas: n.faltas,
  cancelados: n.cancelados,
});

/** Comparecimento = realizados ÷ (realizados + faltas); null sem presença registrada. */
export const comparecimento = (n: Pick<NumerosDoServico, "realizados" | "faltas">) =>
  n.realizados + n.faltas === 0 ? null : n.realizados / (n.realizados + n.faltas);

const NUMERO = new Intl.NumberFormat("pt-BR");
export const numeroEmTexto = (n: number) => NUMERO.format(n);

/** "93,7%" ou "90%" (sem ",0"). */
export function porcentagem(fracao: number | null): string {
  if (fracao === null) return "—";
  const valor = Math.round(fracao * 1000) / 10;
  return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(valor)}%`;
}

/** "+8% em relação a setembro (289)", "−3% …", "Igual a setembro (289)" ou "Em setembro: nenhum". */
export function textoDaComparacao(atual: number, comparacao: { rotulo: string; realizados: number }): string {
  if (comparacao.realizados === 0) return atual === 0 ? `Nenhum também em ${comparacao.rotulo}` : `Nenhum em ${comparacao.rotulo}`;
  const variacao = Math.round(((atual - comparacao.realizados) / comparacao.realizados) * 100);
  if (variacao === 0) return `Igual a ${comparacao.rotulo} (${numeroEmTexto(comparacao.realizados)})`;
  const sinal = variacao > 0 ? "+" : "−";
  return `${sinal}${Math.abs(variacao)}% em relação a ${comparacao.rotulo} (${numeroEmTexto(comparacao.realizados)})`;
}
