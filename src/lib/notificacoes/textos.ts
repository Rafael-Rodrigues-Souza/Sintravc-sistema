/** Puro (a tela também usa): o título de cada tipo de notificação e o link que pode ser seguido. */

/** Os tipos que o sistema grava (a coluna `tipo` usa esta união): um tipo novo sem título não compila. */
export type TipoDeNotificacao =
  | "noticia.agendamento_falhou"
  | "documento.agendamento_falhou"
  | "agenda.presenca_pendente"
  | "agenda.presenca_pendente_resumo"
  | "visao_geral.vigencia"
  | "visao_geral.rascunho_parado"
  | "visao_geral.imagens_sem_alt"
  | "visao_geral.parceiro_vencendo";

const TITULO_DO_TIPO: Record<TipoDeNotificacao, string> = {
  "noticia.agendamento_falhou": "Publicação agendada falhou",
  "documento.agendamento_falhou": "Publicação agendada falhou",
  "agenda.presenca_pendente": "Presença pendente",
  "agenda.presenca_pendente_resumo": "Presenças pendentes",
  "visao_geral.vigencia": "Documento perto do fim da vigência",
  "visao_geral.rascunho_parado": "Rascunho parado",
  "visao_geral.imagens_sem_alt": "Imagens sem texto alternativo",
  "visao_geral.parceiro_vencendo": "Parceria perto de vencer",
};

/** O banco pode guardar um tipo que já saiu do sistema: esse vira “Aviso do painel”. */
export function tituloDaNotificacao(tipo: string): string {
  return TITULO_DO_TIPO[tipo as TipoDeNotificacao] ?? "Aviso do painel";
}

/** O link só é seguido se for uma tela do painel; qualquer outro endereço só marca como lida (E74). */
export function linkSeguro(link: string | null | undefined): string | null {
  if (!link || !link.startsWith("/painel/")) return null;
  // “/painel/../” ou barras invertidas poderiam sair do painel.
  if (link.includes("\\") || /(^|\/)\.\.?(\/|$)/.test(link)) return null;
  return link;
}
