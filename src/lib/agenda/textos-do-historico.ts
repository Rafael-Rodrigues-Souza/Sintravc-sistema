import { bahiaEmCampos, dataNaBahia } from "@/lib/datas";

import { diaCurto, ehResultadoDaPresenca, horaFalada, NOME_DA_ORIGEM, NOME_DO_RESULTADO, type OrigemDaEquipe } from "./regras";

/** O nome do resultado gravado na Atividade, ou um traço se não for um resultado conhecido. */
const nomeDoResultado = (valor: string | null | undefined) => (valor && ehResultadoDaPresenca(valor) ? NOME_DO_RESULTADO[valor] : "—");

/** “Qua, 05/03 às 09h00”, um horário do histórico. */
export const horarioDoHistorico = (iso: string) => `${diaCurto(bahiaEmCampos(new Date(iso)).data)} às ${horaFalada(iso)}`;

/**
 * O título e a linha de detalhe de um registro da Atividade no histórico do atendimento (E68). O nome de quem
 * fez e o motivo vêm à parte. Ação desconhecida ganha um título genérico, para o histórico nunca quebrar.
 */
export function textoDoHistorico(acao: string, detalhe: Record<string, unknown>): { titulo: string; linha: string | null } {
  const texto = (chave: string) => (typeof detalhe[chave] === "string" ? (detalhe[chave] as string) : null);
  switch (acao) {
    case "agendamento.criar": {
      const origem = texto("origem");
      const partes = [
        origem && origem in NOME_DA_ORIGEM ? `Pelo ${NOME_DA_ORIGEM[origem as OrigemDaEquipe].toLowerCase()}` : null,
        detalhe.excecao_limite === true ? "com exceção ao limite" : null,
        detalhe.excecao_suspensao === true ? `com exceção à suspensão (${texto("motivo_excecao_suspensao") ?? "sem motivo"})` : null,
      ].filter(Boolean);
      return { titulo: "Agendado", linha: partes.length ? partes.join(", ") : null };
    }
    case "agendamento.remarcar": {
      const de = texto("de");
      const para = texto("para");
      return { titulo: "Remarcado", linha: de && para ? `De ${horarioDoHistorico(de)} para ${horarioDoHistorico(para)}` : null };
    }
    case "agendamento.presenca": {
      const ate = texto("suspensao_ate");
      return {
        titulo: `Presença registrada: ${nomeDoResultado(texto("para"))}`,
        linha: ate ? `Pessoa suspensa por faltas até ${dataNaBahia(new Date(ate))}` : null,
      };
    }
    case "agendamento.corrigir_presenca": {
      const ate = texto("suspensao_ate");
      return {
        titulo: `Presença corrigida: ${nomeDoResultado(texto("de"))} → ${nomeDoResultado(texto("para"))}`,
        linha: ate ? `Pessoa suspensa por faltas até ${dataNaBahia(new Date(ate))}` : detalhe.suspensao_encerrada === true ? "Suspensão por faltas encerrada" : null,
      };
    }
    case "agendamento.cancelar":
      return { titulo: "Cancelado", linha: texto("cancelado_por_tipo") === "bloqueio" ? "Pelo bloqueio de horário" : null };
    case "agendamento.pendente":
      return { titulo: "Ficou pendente de registro", linha: "Terminou o dia sem presença registrada" };
    default:
      return { titulo: "Alteração no atendimento", linha: null };
  }
}
