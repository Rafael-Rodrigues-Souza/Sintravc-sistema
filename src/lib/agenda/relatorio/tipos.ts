/**
 * O que a tela dos Relatórios (no navegador) e o servidor compartilham (E69), sem banco.
 */

/** "todos", "meus" ou o id de um serviço. */
export type EscolhaDeServico = string;
export const ESCOLHA_TODOS = "todos";
export const ESCOLHA_MEUS = "meus";

/** A escolha padrão do seletor: o Atendimento abre nos seus serviços; o ADM geral e o ADM Atendimento, em todos. */
export const escolhaPadrao = (ehAtendimento: boolean): EscolhaDeServico => (ehAtendimento ? ESCOLHA_MEUS : ESCOLHA_TODOS);

/** A escolha por extenso, na tela do Exportar, no arquivo e na Atividade: “Todos os serviços”, “Meus serviços” ou o nome. */
export function nomeDaEscolha(escolha: EscolhaDeServico, servicos: readonly { nome: string }[]): string {
  if (escolha === ESCOLHA_TODOS) return "Todos os serviços";
  if (escolha === ESCOLHA_MEUS) return "Meus serviços";
  return servicos[0]?.nome ?? "";
}

export const LISTAS = ["realizados", "faltas", "cancelados"] as const;
export type ListaDoRelatorio = (typeof LISTAS)[number];
export const NOME_DA_LISTA: Record<ListaDoRelatorio, string> = { realizados: "Realizados", faltas: "Faltas", cancelados: "Cancelados" };

/** Os formatos do Exportar (RF66): PDF ou planilha do Excel. */
export const FORMATOS = ["pdf", "xlsx"] as const;
export type FormatoDoArquivo = (typeof FORMATOS)[number];

/** As seções que a pessoa marca no Exportar; a assinatura só existe no PDF. */
export const SECOES = ["resumo", "por_dia", "realizados", "faltas_cancelados", "assinatura"] as const;
export type SecaoDoArquivo = (typeof SECOES)[number];
/** Como cada seção aparece no Exportar (Figma 218:35770). */
export const NOME_DA_SECAO: Record<SecaoDoArquivo, string> = {
  resumo: "Resumo por serviço (realizados, faltas, cancelados)",
  por_dia: "Total por dia do período",
  realizados: "Lista de atendimentos com nome e matrícula",
  faltas_cancelados: "Lista de faltas e cancelamentos",
  assinatura: "Espaço para assinatura do responsável",
};
/** As seções que já vêm marcadas, como no Figma. */
export const SECOES_PADRAO: readonly SecaoDoArquivo[] = ["resumo", "por_dia", "realizados", "assinatura"];
/** As seções com nome de pessoa: com elas marcadas, o Exportar mostra o aviso de LGPD. */
export const SECOES_COM_NOMES: readonly SecaoDoArquivo[] = ["realizados", "faltas_cancelados"];
/** As seções que levam dados (a assinatura sozinha não forma um relatório). */
export const temSecaoDeDados = (secoes: readonly SecaoDoArquivo[]) => secoes.some((s) => s !== "assinatura");
/** As seções que o formato aceita, na ordem da tela: a assinatura só existe no PDF. */
export const secoesDoFormato = (formato: FormatoDoArquivo): SecaoDoArquivo[] => SECOES.filter((s) => formato === "pdf" || s !== "assinatura");

/** Linhas por página na Lista de atendimentos da tela (E69). O arquivo exportado leva todas. */
export const POR_PAGINA = 20;

export type NumerosDoServico = { realizados: number; faltas: number; canceladosEquipe: number; canceladosBloqueio: number; cancelados: number; pessoas: number };

/** Quantos atendimentos cada lista tem (as opções do seletor “Mostrar”, E86, e o total da página). */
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
