import { expect, type Locator, type Page } from "@playwright/test";

import { assentar, semAnimacao } from "./responsivo";

/** Ajudantes dos e2e de movimento do site (E83). */

export const estiloDoMovimento = (alvo: Locator) =>
  alvo.evaluate((e) => ({ sobe: getComputedStyle(e).translate, sombra: getComputedStyle(e).boxShadow }));

/** Quanto o elemento sobe com o mouse: nada com “reduzir movimento”. */
export const levantado = (px: number, reduz: boolean) => (reduz ? "none" : `0px -${px}px`);

/**
 * O cartão que é um link (`cartao-interativo` dentro de `area-do-cartao`) com o mouse: sobe 6 px (nada com
 * “reduzir movimento”) e ganha sombra. Com o mouse parado na beira de baixo, continua levantado em vez de
 * subir e descer.
 */
export async function conferirCartaoQueLevanta(page: Page, cartao: Locator, reduz: boolean) {
  await cartao.scrollIntoViewIfNeeded();
  const antes = await estiloDoMovimento(cartao);
  await cartao.hover();
  await semAnimacao(page);
  expect((await estiloDoMovimento(cartao)).sobe).toBe(levantado(6, reduz));
  expect((await estiloDoMovimento(cartao)).sombra).not.toBe(antes.sombra);
  const area = (await cartao.locator("xpath=ancestor-or-self::*[contains(@class, 'area-do-cartao')][1]").boundingBox())!;
  await page.mouse.move(area.x + area.width / 2, area.y + area.height - 2);
  await assentar(page);
  await semAnimacao(page);
  expect((await estiloDoMovimento(cartao)).sobe).toBe(levantado(6, reduz));
}

/** O destaque que desliza (`MarcadorQueDesliza`) do grupo: quantas transições ele roda agora. */
export const destaqueDeslizando = (grupo: Locator) =>
  grupo.locator("span[aria-hidden]").first().evaluate((m) => m.getAnimations().filter((a) => a instanceof CSSTransition).length);

/** O destaque está embaixo da opção com este nome: mesma posição e mesma largura. */
export async function destaqueEmbaixo(grupo: Locator, nome: string | RegExp) {
  const marcador = (await grupo.locator("span[aria-hidden]").first().boundingBox())!;
  const opcao = (await grupo.getByRole("button", { name: nome }).boundingBox())!;
  expect(Math.abs(marcador.x - opcao.x)).toBeLessThan(1);
  expect(Math.abs(marcador.width - opcao.width)).toBeLessThan(1);
}
