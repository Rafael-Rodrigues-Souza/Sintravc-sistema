import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { codigoTotp } from "../src/lib/acesso/totp";
import { codigoDoGoogle } from "../src/testes/google";
import { RESPONSIVO } from "../playwright.config";

import { alvosDeToquePequenos } from "./alvo-de-toque";
import { consultar } from "./banco";
import { apertar } from "./entrar";
import { semAnimacao, semRolagemLateral } from "./responsivo";

/**
 * Entrar com Google (E91). A página do Google é trocada por uma de mentira, com a conta para escolher; a
 * conversa entre os servidores é simulada por src/testes/google-falso.mjs (playwright.config.ts).
 */
const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "perfilVer" | "atd", PessoaDeTeste>;

const botao = (page: Page) => page.getByRole("button", { name: "Entrar com Google" });
const recusa = (page: Page) => page.getByRole("alert").filter({ hasText: "Não foi possível entrar com o Google" });

/** A tela do Google: escolher a conta volta com o código dela; cancelar volta com o erro. */
async function googleDeMentira(page: Page, email: string) {
  await page.route("https://accounts.google.com/**", async (rota) => {
    const pedido = new URL(rota.request().url()).searchParams;
    const volta = (dados: Record<string, string>) =>
      `${pedido.get("redirect_uri")}?${new URLSearchParams({ state: pedido.get("state")!, ...dados })}`.replaceAll("&", "&amp;");
    await rota.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><h1>Escolha uma conta</h1>
        <p><a href="${volta({ code: codigoDoGoogle({ email }) })}">${email}</a></p>
        <p><a href="${volta({ error: "access_denied" })}">Cancelar</a></p>`,
    });
  });
}

test("Comunicação entra só com o Google e vê o painel", async ({ page }) => {
  await googleDeMentira(page, pessoas.perfilVer.email);
  await page.goto("/painel/entrar");
  await botao(page).click();
  await page.getByRole("link", { name: pessoas.perfilVer.email }).click();

  await expect(page).toHaveURL(/\/painel$/);
  await expect(page.getByRole("navigation", { name: "Menu do painel" })).toContainText(pessoas.perfilVer.nome);
});

test("pelo teclado, o Administrador geral entra com o Google e ainda digita o código", async ({ page }) => {
  await googleDeMentira(page, pessoas.adm.email);
  await page.goto("/painel/entrar");
  // Tab a partir de “Esqueci minha senha” chega ao botão, e Enter aciona.
  await page.getByRole("link", { name: "Esqueci minha senha" }).focus();
  await page.keyboard.press("Tab");
  await expect(botao(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: pessoas.adm.email }).press("Enter");

  await expect(page.getByRole("heading", { name: "Digite o código" })).toBeVisible();
  // Sem o código, o painel continua fechado.
  await page.goto("/painel");
  await expect(page).toHaveURL(/\/painel\/entrar/);
  await page.goto("/painel/entrar/codigo");
  await page.getByLabel("Número 1 de 6").fill(await codigoTotp(pessoas.adm.segredoTotp));
  await page.getByRole("button", { name: "Confirmar e entrar" }).click();
  await expect(page).toHaveURL(/\/painel$/);
  await expect(page.getByRole("navigation", { name: "Menu do painel" })).toContainText("Administrador geral");
});

test("e-mail sem convite e cancelar no Google mostram a mesma recusa, no mesmo endereço", async ({ page }) => {
  const desconhecido = "alguem.de.fora@gmail.com";
  await googleDeMentira(page, desconhecido);
  const vistos: string[] = [];
  for (const escolha of [desconhecido, "Cancelar"]) {
    await page.goto("/painel/entrar");
    await botao(page).click();
    await page.getByRole("link", { name: escolha }).click();
    await expect(recusa(page)).toContainText("Entre com o e-mail e a senha ou fale com o administrador.");
    vistos.push(`${page.url()} ${await recusa(page).innerText()}`);
  }
  expect(vistos[0]).toBe(vistos[1]);
  expect(new URL(page.url()).search).toBe("?motivo=google");
  expect(await consultar((sql) => sql`SELECT id FROM pessoa_equipe WHERE email = ${desconhecido}`)).toHaveLength(0);
});

test("com a sessão expirada, o Google volta para a página em que a pessoa estava", async ({ page }) => {
  await googleDeMentira(page, pessoas.atd.email);
  await page.goto("/painel/agenda");
  await expect(page).toHaveURL(/voltar=%2Fpainel%2Fagenda/);
  await botao(page).click();
  await page.getByRole("link", { name: pessoas.atd.email }).click();
  await expect(page).toHaveURL(/\/painel\/agenda/);
});

test("enquanto o Google não abre, o botão avisa e não aceita outro toque", async ({ page }) => {
  await page.goto("/painel/entrar");
  let soltar = () => {};
  const segurar = new Promise<void>((ok) => (soltar = ok));
  await page.route("**/painel/entrar", async (rota) => {
    if (rota.request().method() === "POST") await segurar;
    await rota.abort();
  });
  await botao(page).click();
  await expect(page.getByRole("button", { name: "Abrindo o Google…" })).toBeDisabled();
  soltar();
  // Sem internet: a tela diz o que houve e o botão volta.
  await expect(page.getByRole("alert").filter({ hasText: "Não foi possível abrir o Google" })).toContainText("Sem conexão");
  await expect(botao(page)).toBeEnabled();
});

test("o botão do Google e a recusa cabem na tela, nos dois temas @responsivo", async ({ page }, testInfo) => {
  const toque = testInfo.project.use.hasTouch === true;
  await googleDeMentira(page, "alguem.de.fora@gmail.com");
  for (const tema of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: tema });
    await page.goto("/painel/entrar");
    await apertar(botao(page), toque);
    await apertar(page.getByRole("link", { name: "Cancelar" }), toque);
    await expect(recusa(page)).toBeVisible();
    await semAnimacao(page);
    await botao(page).scrollIntoViewIfNeeded();
    await expect(botao(page)).toBeInViewport({ ratio: 1 });
    await semRolagemLateral(page);
    if (toque) expect(await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: "main" })).toEqual([]);
  }
});
