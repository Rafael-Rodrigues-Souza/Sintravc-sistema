import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { entrarComo } from "./responsivo";

// Botões que mostram a ação em andamento (issue #126; E83, E23, RNF09), pela tela, como a pessoa usaria.

type Chave = "adm" | "editar";
const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<Chave, PessoaDeTeste>;

const SEM_CONEXAO = "Sem conexão com o servidor. Confira a internet e tente de novo.";

/** As server actions (cabeçalho next-action) falham como se a internet tivesse caído; o resto da página segue. */
async function semInternetNasAcoes(page: Page) {
  await page.route("**/*", (rota) => (rota.request().headers()["next-action"] ? rota.abort("internetdisconnected") : rota.fallback()));
}

test.describe("Botão em andamento · sem conexão", () => {
  test("Entrar sem conexão: o botão volta ao normal e o aviso aparece", async ({ page }) => {
    await page.goto("/painel/entrar");
    await page.getByLabel("E-mail de trabalho").fill(pessoas.adm.email);
    await page.getByLabel("Senha").fill(pessoas.adm.senha);
    await semInternetNasAcoes(page);
    const botao = page.getByRole("button", { name: "Continuar" });
    await botao.click();

    await expect(page.getByText(SEM_CONEXAO)).toBeVisible();
    await expect(botao).toBeEnabled();
    await expect(botao).not.toHaveAttribute("aria-busy");
  });

  test("Editar acesso na Equipe sem conexão: o botão volta ao normal e o aviso aparece", async ({ page }) => {
    await entrarComo(page, pessoas.adm, "/painel/equipe");
    const item = page.getByRole("menuitem", { name: /^Editar acesso/ });
    await expect(async () => {
      if (!(await item.isVisible())) await page.getByRole("button", { name: /^Ações de Elisa Editar/ }).click();
      await expect(item).toBeVisible({ timeout: 2_000 });
    }).toPass();
    await item.click();

    const modal = page.getByRole("dialog", { name: "Editar acesso" });
    await semInternetNasAcoes(page);
    const botao = modal.getByRole("button", { name: "Salvar alterações" });
    await botao.click();

    await expect(modal.getByText(SEM_CONEXAO)).toBeVisible();
    await expect(botao).toBeEnabled();
    await expect(botao).not.toHaveAttribute("aria-busy");
  });
});
