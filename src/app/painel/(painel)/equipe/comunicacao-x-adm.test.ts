import { describe, expect, it } from "vitest";

import { ITENS_COMUNICACAO_X_ADM } from "./comunicacao-x-adm";

describe("cartão Comunicação × Administrador geral (RF52, E41)", () => {
  it("segue a matriz: a Comunicação faz as 6 primeiras e nenhuma das outras", () => {
    expect(ITENS_COMUNICACAO_X_ADM.map((i) => i.comunicacaoFaz())).toEqual([
      ...Array(6).fill(true),
      ...Array(ITENS_COMUNICACAO_X_ADM.length - 6).fill(false),
    ]);
  });
});
