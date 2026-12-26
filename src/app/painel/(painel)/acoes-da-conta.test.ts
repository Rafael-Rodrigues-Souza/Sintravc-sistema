import { inspect } from "node:util";

import { DrizzleQueryError } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";

const falhar = vi.hoisted(() => vi.fn());
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/acesso/sessao-da-equipe", () => ({ sessaoDaEquipe: async () => ({ id: "p1" }) }));
vi.mock("@/lib/acesso/duas-etapas", () => ({ qrEmDataUri: vi.fn() }));
vi.mock("@/lib/parametros", () => ({ lerParametro: vi.fn() }));
vi.mock("@/lib/acesso/alterar-senha", () => ({ alterarSenha: falhar }));
vi.mock("@/lib/acesso/trocar-aparelho", () => ({
  comecarTrocaDeAparelho: falhar,
  concluirTrocaDeAparelho: falhar,
  cancelarTrocaDeAparelho: falhar,
}));

import { acaoAlterarSenha, acaoComecarTroca, acaoConcluirTroca } from "./acoes-da-conta";

const formulario = (dados: Record<string, string>) => {
  const f = new FormData();
  for (const [nome, valor] of Object.entries(dados)) f.set(nome, valor);
  return f;
};

afterEach(() => vi.restoreAllMocks());

// O erro do Drizzle traz os valores da consulta, e o do Postgres pode trazer a linha inteira (E98).
it.each([
  ["alterar a senha", acaoAlterarSenha, { atual: "a", senha: "b", confirmacao: "b" }],
  ["começar a troca", acaoComecarTroca, { atual: "a", tipo: "app", codigo: "123456" }],
  ["concluir a troca", acaoConcluirTroca, { codigo: "123456" }],
])("%s: se o banco falhar, o log diz o que houve, sem os valores gravados", async (_nome, acao, dados) => {
  const doPostgres = Object.assign(new Error("null value violates not-null constraint"), {
    code: "23502",
    table_name: "verificacao",
    detail: "Failing row contains (SEGREDO-NOVO).",
  });
  falhar.mockRejectedValue(new DrizzleQueryError("insert into verificacao values ($1)", ["SEGREDO-NOVO"], doPostgres));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  expect(await acao(formulario(dados))).toMatchObject({ ok: false, erro: expect.stringContaining("Nada foi alterado") });

  const registrado = inspect(log.mock.calls, { depth: null, showHidden: true });
  expect(registrado).toContain("23502");
  expect(registrado).toContain("insert into verificacao");
  expect(registrado).not.toContain("SEGREDO-NOVO");
});
