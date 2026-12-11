import { expect, test } from "@playwright/test";

import { apertar } from "./entrar";
import { entrarComoAdm, semRolagemLateral } from "./responsivo";

/**
 * 404 do painel (#63, E23, N2): um endereço que não existe dentro de /painel mostra a 404 com o menu
 * do painel, e não a moldura do site. A 500 do painel é conferida no unitário (erro-do-painel.test.ts).
 */
test.describe("404 do painel", { tag: "@responsivo" }, () => {
  test("endereço que não existe: a 404 dentro do painel, com o menu e o atalho para a Visão geral", async ({ page, hasTouch }) => {
    await entrarComoAdm(page, "/painel", { toque: hasTouch });
    const resposta = await page.goto("/painel/conteudos/endereco-que-nao-existe");
    expect(resposta?.status()).toBe(404);

    await expect(page.getByRole("heading", { level: 1, name: "Página não encontrada" })).toBeVisible();
    // O menu do painel (lateral no computador, barra de baixo no celular), sem o rodapé nem o aviso de cookies do site.
    await expect(page.locator("#menu-do-painel, nav[data-barra-de-baixo]").filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByRole("contentinfo")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Aviso de cookies" })).toHaveCount(0);
    await semRolagemLateral(page);

    await apertar(page.getByRole("main").getByRole("link", { name: "Voltar para a Visão geral" }), hasTouch);
    await expect(page).toHaveURL(/\/painel$/);
  });
});
