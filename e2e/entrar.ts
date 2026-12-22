import type { Locator, Page } from "@playwright/test";

import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { codigoTotp } from "../src/lib/acesso/totp";

export type Credenciais = Pick<PessoaDeTeste, "email" | "senha" | "segredoTotp">;

/** Toca no celular e no tablet; clica com o mouse no notebook e no desktop. */
export async function apertar(alvo: Locator, toque: boolean) {
  if (toque) await alvo.tap();
  else await alvo.click();
}

/**
 * Entra no painel pela tela de entrar, que já precisa estar aberta: e-mail, senha, “Continuar”,
 * código das duas etapas e “Confirmar e entrar”. Termina quando a página sai de /painel/entrar.
 * Usado pelos e2e e pela skill conferir-responsivo.
 */
export async function entrarNoPainel(page: Page, pessoa: Credenciais, { toque = false } = {}) {
  await page.getByLabel("E-mail de trabalho").fill(pessoa.email);
  await page.getByLabel("Senha").fill(pessoa.senha);
  // Espera a resposta da server action antes de seguir (o React limpa o formulário ao terminar).
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST"),
    apertar(page.getByRole("button", { name: "Continuar" }), toque),
  ]);
  await page.getByLabel("Número 1 de 6").fill(await codigoTotp(pessoa.segredoTotp));
  await apertar(page.getByRole("button", { name: "Confirmar e entrar" }), toque);
  await page.waitForURL((url) => !url.pathname.startsWith("/painel/entrar"));
}

/**
 * Sai do painel pelo menu da conta (E78): no computador, o cartão do pé do menu lateral abre o menu
 * com “Sair”; no celular, o avatar do topo abre a folha “Sua conta”.
 */
export async function sairDoPainel(page: Page, { toque = false } = {}) {
  const cartao = page.getByRole("button", { name: /^Sua conta: / });
  if (await cartao.isVisible()) {
    await apertar(cartao, toque);
    await apertar(page.getByRole("menuitem", { name: "Sair" }), toque);
    return;
  }
  await apertar(page.getByRole("button", { name: "Sua conta", exact: true }), toque);
  await apertar(page.getByRole("dialog", { name: "Sua conta" }).getByRole("button", { name: "Sair" }), toque);
}

/**
 * Um IP só deste teste (E92). Sem ele, todos os testes chegam do mesmo endereço (::1) e os erros de
 * propósito de um teste somam no limite por IP dos outros. O Next mantém o x-forwarded-for recebido.
 */
export async function ipProprio(page: Page) {
  const ip = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  return ip;
}
