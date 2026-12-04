import { describe, expect, it } from "vitest";

import { naBahia } from "@/testes/datas";

import { mensagemParaPessoa } from "./mensagem";

describe("mensagem pronta para a pessoa (E68)", () => {
  const base = { pessoa: "Gilson Souza", servico: "Salão", inicio: naBahia("2030-03-05", "09:00") };

  it("cancelamento, com o motivo", () => {
    expect(mensagemParaPessoa({ ...base, motivo: "Profissional doente." })).toBe(
      "Olá! Aqui é do SINTRAVC. O atendimento de Gilson Souza em Salão, 05/03 às 09h00, foi cancelado. Motivo: Profissional doente.",
    );
  });

  it("remarcação, com o novo dia e horário no fuso da Bahia", () => {
    expect(mensagemParaPessoa({ ...base, motivo: "Troca de agenda", remarcadoPara: naBahia("2030-03-06", "22:30") })).toBe(
      "Olá! Aqui é do SINTRAVC. O atendimento de Gilson Souza em Salão, 05/03 às 09h00, foi remarcado para 06/03 às 22h30. Motivo: Troca de agenda.",
    );
  });

  it("sem motivo ainda, sem a frase do motivo", () => {
    expect(mensagemParaPessoa({ ...base, motivo: "  " })).toBe("Olá! Aqui é do SINTRAVC. O atendimento de Gilson Souza em Salão, 05/03 às 09h00, foi cancelado.");
  });
});
