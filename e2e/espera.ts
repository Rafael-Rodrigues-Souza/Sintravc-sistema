import { expect, type Locator, type Page, type Route } from "@playwright/test";

/** Segura os pedidos da página nova (os do App Router levam o cabeçalho RSC) e das server actions (next-action) até `soltar`, para a espera ficar na tela. */
export async function segurarPaginaNova(page: Page) {
  const presos: Route[] = [];
  let segurando = true;
  await page.route("**/*", async (rota) => {
    const cabecalhos = rota.request().headers();
    if (segurando && (cabecalhos["rsc"] === "1" || cabecalhos["next-action"])) presos.push(rota);
    else await rota.fallback();
  });
  return async function soltar() {
    segurando = false;
    for (const rota of presos.splice(0)) await rota.fallback();
  };
}

/** Esperando a página nova: o esmaecer tem o atraso do `--atraso-espera` (100 ms) no estilo, para a página que chega na hora não piscar, e chega a 0,6. */
export async function conferirEspera(alvo: Locator) {
  await expect(alvo.locator("[data-carregando]")).toBeAttached();
  expect(await alvo.evaluate((e) => getComputedStyle(e).transitionDelay)).toBe("0.1s");
  await expect.poll(() => alvo.evaluate((e) => getComputedStyle(e).opacity)).toBe("0.6");
}

/** As server actions (cabeçalho next-action) falham como se a internet tivesse caído; o resto da página segue. */
export async function semInternetNasAcoes(page: Page) {
  await page.route("**/*", (rota) => (rota.request().headers()["next-action"] ? rota.abort("internetdisconnected") : rota.fallback()));
}

/** As server actions enviadas, pelo id de cada uma (clique duplo não pode mandar a mesma duas vezes). */
export function contarAcoes(page: Page) {
  const enviadas: string[] = [];
  page.on("request", (pedido) => {
    const acao = pedido.headers()["next-action"];
    if (acao) enviadas.push(acao);
  });
  return enviadas;
}
