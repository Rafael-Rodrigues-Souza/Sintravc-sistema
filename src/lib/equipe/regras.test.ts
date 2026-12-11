import { describe, expect, it } from "vitest";

import { acoesDaSituacao, esquemaDoNome, NOME_MAXIMO } from "./regras";

describe("esquemaDoNome (E78): o mesmo do convite, do Editar acesso e do Editar perfil", () => {
  it("aceita até 80 caracteres, recusa o 81º e tira os espaços das pontas", () => {
    expect(NOME_MAXIMO).toBe(80);
    expect(esquemaDoNome().safeParse("a".repeat(80)).success).toBe(true);
    expect(esquemaDoNome().safeParse(`  ${"a".repeat(80)}  `).data).toBe("a".repeat(80));
    const longo = esquemaDoNome().safeParse("a".repeat(81));
    expect(longo.error?.issues[0]?.message).toBe("O nome pode ter até 80 caracteres.");
  });

  it("vazio ou só espaços: recusa com a frase de cada tela", () => {
    expect(esquemaDoNome().safeParse("   ").error?.issues[0]?.message).toBe("Informe o nome da pessoa.");
    expect(esquemaDoNome("Informe o seu nome.").safeParse("").error?.issues[0]?.message).toBe("Informe o seu nome.");
  });
});

describe("acoesDaSituacao (E41)", () => {
  it("cada situação tem as suas ações, e a desativada só reativa", () => {
    expect(acoesDaSituacao("ativa")).toEqual(["editar", "nova_senha", "redefinir_duas_etapas", "desativar"]);
    expect(acoesDaSituacao("pendente")).toEqual(["editar", "reenviar_convite", "cancelar_convite"]);
    expect(acoesDaSituacao("desativada")).toEqual(["reativar"]);
  });
});
