import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO, URL_MAILPIT } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { apertar, entrarNoPainel, ipProprio } from "./entrar";
import { entrarComo, semAnimacao, semRolagemLateral, telaEstreita } from "./responsivo";

/** Segurança da própria conta pelo menu da conta (issue #109, US45, E98). */
const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"contaSenha" | "perfilVer", PessoaDeTeste>;
const SENHA_NOVA = "OnibusNovo2027";

const cartao = (page: Page) => page.getByRole("button", { name: /^Sua conta: / });
const janela = (page: Page) => page.getByRole("dialog", { name: "Alterar senha" });
const campo = (page: Page, rotulo: string) => janela(page).getByLabel(rotulo, { exact: true });
const salvar = (page: Page) => janela(page).getByRole("button", { name: "Salvar senha" });

async function preencher(page: Page, atual: string, nova: string, confirmacao = nova) {
  await campo(page, "Senha atual *").fill(atual);
  await campo(page, "Nova senha *").fill(nova);
  await campo(page, "Confirmar nova senha *").fill(confirmacao);
}

test("Alterar senha pelo teclado: avisa os erros, troca, mantém esta sessão e encerra a do outro aparelho (US45)", async ({ page, browser }) => {
  await ipProprio(page);
  await entrarComo(page, pessoas.contaSenha, "/painel");
  const outro = await browser.newContext();
  const outraPagina = await outro.newPage();
  await entrarComo(outraPagina, pessoas.contaSenha, "/painel");

  await cartao(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Editar perfil" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Alterar senha" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(janela(page)).toBeVisible();
  await expect(campo(page, "Senha atual *")).toBeFocused();

  // O gerenciador de senhas acha cada campo.
  await expect(campo(page, "Senha atual *")).toHaveAttribute("autocomplete", "current-password");
  await expect(campo(page, "Nova senha *")).toHaveAttribute("autocomplete", "new-password");
  await expect(campo(page, "Confirmar nova senha *")).toHaveAttribute("autocomplete", "new-password");

  // Esc fecha, devolve o foco ao cartão, e a janela reabre em branco.
  await page.keyboard.type("rascunho");
  await page.keyboard.press("Escape");
  await expect(janela(page)).toBeHidden();
  await expect(cartao(page)).toBeFocused();
  await cartao(page).click();
  await page.getByRole("menuitem", { name: "Alterar senha" }).click();
  await expect(campo(page, "Senha atual *")).toHaveValue("");

  // Vazia, confirmação diferente e senha atual errada: o aviso e o foco no campo certo.
  await page.keyboard.press("Enter");
  await expect(janela(page).getByRole("alert")).toContainText("Digite a sua senha atual.");
  await expect(campo(page, "Senha atual *")).toHaveAccessibleDescription("Digite a sua senha atual.");
  await preencher(page, pessoas.contaSenha.senha, SENHA_NOVA, "OnibusNovo2028");
  await salvar(page).click();
  await expect(janela(page).getByRole("alert")).toContainText("As duas senhas não são iguais");
  await expect(campo(page, "Confirmar nova senha *")).toBeFocused();
  await expect(campo(page, "Confirmar nova senha *")).toHaveAccessibleDescription(/As duas senhas não são iguais/);
  await preencher(page, "senha-errada-1", SENHA_NOVA);
  await salvar(page).click();
  await expect(janela(page).getByRole("alert")).toContainText("Senha atual incorreta. Confira e tente de novo.");
  await expect(campo(page, "Senha atual *")).toBeFocused();
  // O que foi digitado continua lá.
  await expect(campo(page, "Nova senha *")).toHaveValue(SENHA_NOVA);

  // A senha de agora não pode ser a nova (RN47).
  await preencher(page, pessoas.contaSenha.senha, pessoas.contaSenha.senha);
  await salvar(page).click();
  await expect(janela(page).getByRole("alert")).toContainText("Esta senha já foi usada");
  await expect(campo(page, "Nova senha *")).toHaveAccessibleDescription(/Esta senha já foi usada.*Requisitos da senha/);

  // Sem internet: avisa, o botão volta, e nada se perde.
  await preencher(page, pessoas.contaSenha.senha, SENHA_NOVA);
  await page.context().setOffline(true);
  await salvar(page).click();
  await expect(janela(page).getByRole("alert")).toContainText("Sem conexão com o servidor");
  await page.context().setOffline(false);

  await campo(page, "Confirmar nova senha *").press("Enter");
  await expect(page.getByText("Senha alterada. As outras sessões foram encerradas.")).toBeVisible();
  await expect(janela(page)).toBeHidden();

  // Esta sessão continua; a do outro aparelho acabou.
  await page.goto("/painel/conteudos");
  await expect(page).toHaveURL(/\/painel\/conteudos/);
  await outraPagina.goto("/painel/conteudos");
  await expect(outraPagina.getByText("Sua sessão expirou")).toBeVisible();

  // No outro aparelho, a pessoa entra com a senha nova.
  await outraPagina.goto("/painel/entrar");
  await entrarNoPainel(outraPagina, { ...pessoas.contaSenha, senha: SENHA_NOVA });
  await expect(cartao(outraPagina)).toBeVisible();
  await outro.close();

  // O aviso chegou por e-mail (M03).
  await expect
    .poll(async () => {
      const busca = await fetch(`${URL_MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${pessoas.contaSenha.email}"`)}`);
      return ((await busca.json()) as { messages: { Subject: string }[] }).messages.map((m) => m.Subject);
    })
    .toContain("Sua senha do painel foi alterada");
});

test("Alterar senha com toque: cabe na tela, mostra o erro e fecha no Cancelar @responsivo", async ({ page }, testInfo) => {
  const toque = testInfo.project.use.hasTouch === true;
  await ipProprio(page);
  await entrarComo(page, pessoas.perfilVer, "/painel", { toque });
  if (telaEstreita(page)) {
    await apertar(page.getByRole("button", { name: "Sua conta", exact: true }), toque);
    await apertar(page.getByRole("dialog", { name: "Sua conta" }).getByRole("button", { name: "Alterar senha" }), toque);
  } else {
    await apertar(cartao(page), toque);
    await apertar(page.getByRole("menuitem", { name: "Alterar senha" }), toque);
  }
  await expect(janela(page)).toBeVisible();
  await semAnimacao(page);
  await semRolagemLateral(page);
  const tela = page.viewportSize()!;
  const caixa = (await janela(page).boundingBox())!;
  expect(caixa.x).toBeGreaterThanOrEqual(0);
  expect(caixa.y).toBeGreaterThanOrEqual(0);
  expect(caixa.x + caixa.width).toBeLessThanOrEqual(tela.width);
  expect(caixa.y + caixa.height).toBeLessThanOrEqual(tela.height + 1);
  if (toque) expect(await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: "[role=dialog]" })).toEqual([]);

  await preencher(page, "senha-errada-1", SENHA_NOVA);
  await apertar(salvar(page), toque);
  await expect(janela(page).getByRole("alert")).toBeInViewport();
  await expect(janela(page).locator("#senha-atual-mensagem")).toHaveText("Senha atual incorreta. Confira e tente de novo.");
  await expect(janela(page).locator("#senha-atual-mensagem")).toBeInViewport();
  await expect(campo(page, "Senha atual *")).toBeFocused();

  await expect(janela(page).getByRole("link", { name: "Peça uma nova senha por e-mail" })).toHaveAttribute("href", "/painel/entrar/esqueci");
  await apertar(janela(page).getByRole("button", { name: "Cancelar" }), toque);
  await expect(janela(page)).toBeHidden();
});
