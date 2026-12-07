/** Puro (a tela também usa): o título de cada tipo de notificação e o link que pode ser seguido. */

const TITULO_DO_TIPO: Record<string, string> = {
  "noticia.agendamento_falhou": "Publicação agendada falhou",
  "documento.agendamento_falhou": "Publicação agendada falhou",
  "agenda.presenca_pendente": "Presença pendente",
  "agenda.presenca_pendente_resumo": "Presenças pendentes",
  "visao_geral.vigencia": "Documento perto do fim da vigência",
  "visao_geral.rascunho_parado": "Rascunho parado",
  "visao_geral.imagens_sem_alt": "Imagens sem texto alternativo",
  "visao_geral.parceiro_vencendo": "Parceria perto de vencer",
};

export function tituloDaNotificacao(tipo: string): string {
  return TITULO_DO_TIPO[tipo] ?? "Aviso do painel";
}

/** O link só é seguido se for uma tela do painel; qualquer outro endereço só marca como lida (E74). */
export function linkSeguro(link: string | null | undefined): string | null {
  if (!link || !link.startsWith("/painel/")) return null;
  // “/painel/../” ou barras invertidas poderiam sair do painel.
  if (link.includes("\\") || /(^|\/)\.\.?(\/|$)/.test(link)) return null;
  return link;
}
