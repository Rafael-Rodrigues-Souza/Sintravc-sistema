import { describe, expect, it } from "vitest";

import { naBahia } from "@/testes/datas";

import { textoDoHistorico } from "./textos-do-historico";

describe("textos do histórico do atendimento (E68)", () => {
  it("agendado, com a origem e as exceções", () => {
    expect(textoDoHistorico("agendamento.criar", { origem: "telefone", excecao_limite: true })).toEqual({ titulo: "Agendado", linha: "Pelo telefone, com exceção ao limite" });
    expect(textoDoHistorico("agendamento.criar", { origem: "balcao", excecao_limite: false, excecao_suspensao: true, motivo_excecao_suspensao: "Retorno" })).toEqual({
      titulo: "Agendado",
      linha: "Pelo balcão, com exceção à suspensão (Retorno)",
    });
  });

  it("remarcado, de qual horário para qual, no fuso da Bahia", () => {
    const de = naBahia("2030-03-05", "09:00").toISOString();
    const para = naBahia("2030-03-06", "10:30").toISOString();
    expect(textoDoHistorico("agendamento.remarcar", { de, para })).toEqual({ titulo: "Remarcado", linha: "De Ter, 05/03 às 09h00 para Qua, 06/03 às 10h30" });
  });

  it("presença, correção, cancelamento pelo bloqueio e pendente", () => {
    expect(textoDoHistorico("agendamento.presenca", { para: "faltou", suspensao_ate: naBahia("2030-03-26", "09:00").toISOString() })).toEqual({
      titulo: "Presença registrada: Faltou",
      linha: "Pessoa suspensa por faltas até 26/03/2030",
    });
    expect(textoDoHistorico("agendamento.corrigir_presenca", { de: "faltou", para: "concluido", suspensao_encerrada: true })).toEqual({
      titulo: "Presença corrigida: Faltou → Atendido",
      linha: "Suspensão por faltas encerrada",
    });
    expect(textoDoHistorico("agendamento.cancelar", { cancelado_por_tipo: "bloqueio" })).toEqual({ titulo: "Cancelado", linha: "Pelo bloqueio de horário" });
    expect(textoDoHistorico("agendamento.pendente", {}).titulo).toBe("Ficou pendente de registro");
    expect(textoDoHistorico("outra.coisa", {}).titulo).toBe("Alteração no atendimento");
  });
});
