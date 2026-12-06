import { describe, expect, it } from "vitest";

import { acoesDaSituacao } from "./regras";

describe("acoesDaSituacao (E41)", () => {
  it("cada situação tem as suas ações, e a desativada só reativa", () => {
    expect(acoesDaSituacao("ativa")).toEqual(["editar", "nova_senha", "redefinir_duas_etapas", "desativar"]);
    expect(acoesDaSituacao("pendente")).toEqual(["editar", "reenviar_convite", "cancelar_convite"]);
    expect(acoesDaSituacao("desativada")).toEqual(["reativar"]);
  });
});
