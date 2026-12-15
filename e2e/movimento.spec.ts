import { expect, test, type Page } from "@playwright/test";

import { semAvisoDeCookies } from "./dados-do-site";
import { apertar } from "./entrar";
import { conferirEspera, segurarPaginaNova } from "./espera";
import { carrosselComDois, conferirMovimentoDaHome, limparHome } from "./pagina-inicial";
import { entrarComo, entrarComoAdm, pessoas, semAnimacao, telaEstreita } from "./responsivo";

/** Movimento da interface (E83): os cartões e botões da Home, a troca de tema, e “reduzir movimento” em tudo que abre e fecha. */

type Quadro = { nome: string; alvo: string; transform: string };

/** Guarda como cada animação de abrir e fechar começa: o nome e a posição no primeiro quadro. */
async function anotarAnimacoes(page: Page) {
  await page.addInitScript(() => {
    const vistas: Quadro[] = [];
    Object.assign(window, { vistas });
    document.addEventListener("animationstart", (evento) => {
      const alvo = evento.target as HTMLElement;
      const animacao = alvo.getAnimations().find((a) => a instanceof CSSAnimation && a.animationName === evento.animationName);
      if (!animacao) return;
      const onde = animacao.currentTime;
      animacao.currentTime = 0;
      vistas.push({ nome: evento.animationName, alvo: alvo.getAttribute("role") ?? alvo.tagName, transform: getComputedStyle(alvo).transform });
      animacao.currentTime = onde;
    });
  });
}
const vistas = (page: Page) => page.evaluate(() => (window as unknown as { vistas: Quadro[] }).vistas);
/** Como entrou o que tem este papel: a posição no primeiro quadro. */
const entrada = async (page: Page, papel: string) => (await vistas(page)).find((v) => v.alvo === papel)?.transform;
const PARADO = /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/;

test("no toque, o cartão da Home não levanta nem perde o lugar @responsivo", async ({ page, hasTouch }) => {
  test.skip(!hasTouch, "só nos aparelhos de toque");
  await page.goto("/");
  const cartao = page.getByTestId("acesso-rapido").getByRole("link").first();
  await cartao.scrollIntoViewIfNeeded();
  await cartao.hover();
  await semAnimacao(page);
  expect(await cartao.evaluate((e) => getComputedStyle(e).translate)).toBe("none");
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  const reduz = reducedMotion === "reduce";

  test(`Home: com o mouse em cima, o cartão ${reduz ? "ganha sombra sem sair do lugar, com menos movimento pedido" : "levanta e ganha sombra, sem tremer na beira de baixo"}; a seta ${reduz ? "não sobe" : "sobe"} e o traço fica parado`, async ({ page }) => {
    await limparHome();
    await carrosselComDois(`Home e2e movimento ${Date.now()}`);
    try {
      await page.emulateMedia({ reducedMotion });
      await page.goto("/");
      await conferirMovimentoDaHome(page, reduz);
    } finally {
      await limparHome();
    }
  });

  test(`painel: o sino e o painel lateral (na tela estreita, a folha de baixo) ${reduz ? "só esmaecem, com menos movimento pedido" : "entram deslizando"} @responsivo`, async ({ page, hasTouch }) => {
    await page.emulateMedia({ reducedMotion });
    await anotarAnimacoes(page);
    const conferir = async () => {
      await expect.poll(() => entrada(page, "dialog")).toBeDefined();
      if (reduz) expect(await entrada(page, "dialog")).toMatch(PARADO);
      else expect(await entrada(page, "dialog")).not.toMatch(PARADO);
    };

    await entrarComoAdm(page, "/painel", { toque: hasTouch });
    await apertar(page.getByRole("button", { name: /^Notificações/ }).filter({ visible: true }), hasTouch);
    await expect(page.getByRole("dialog", { name: "Notificações" })).toBeVisible();
    await conferir();

    await page.goto("/painel/servicos");
    await apertar(page.getByRole("button", { name: "Novo serviço" }).filter({ visible: true }).first(), hasTouch);
    await expect(page.getByRole("dialog", { name: "Novo serviço" })).toBeVisible();
    await conferir();
  });

  test(`troca de tema ${reduz ? "na hora, com menos movimento pedido" : "animada"}: a escolha fica guardada e a marca da troca não sobra, mesmo com cliques seguidos @responsivo`, async ({ page, hasTouch }) => {
    await page.emulateMedia({ reducedMotion, colorScheme: "light" });
    const erros: string[] = [];
    page.on("pageerror", (erro) => erros.push(erro.message));
    await page.goto("/contato");
    await page.evaluate(() => {
      const original = document.startViewTransition.bind(document);
      const registro = Object.assign(window, { trocas: 0, animado: [] as string[] });
      document.startViewTransition = ((mudar: () => void) => {
        // O que já animava antes do clique (o aviso de cookies entrando, a cor do botão com o mouse em cima) não conta.
        const antes = new Set(document.getAnimations());
        const troca = original(mudar);
        if (registro.trocas++ === 0)
          void troca.ready.then(() => {
            registro.animado = document
              .getAnimations()
              .filter((a) => !antes.has(a))
              .map(
                (a) =>
                  (a.effect as KeyframeEffect).pseudoElement ??
                  `${(a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty} em ${(a.effect as KeyframeEffect).target?.outerHTML.slice(0, 120)}`,
              );
          });
        return troca;
      }) as typeof document.startViewTransition;
    });
    const html = page.locator("html");
    const botao = (nome: "claro" | "escuro") => page.getByRole("button", { name: new RegExp(`tema ${nome}$`, "i") }).filter({ visible: true }).first();
    const semMarca = async () => {
      await expect(html).not.toHaveAttribute("data-trocando-tema");
      expect(await page.locator("[data-tema-parte]").evaluateAll((partes) => partes.filter((p) => (p as HTMLElement).style.viewTransitionName).length)).toBe(0);
    };

    await apertar(botao("escuro"), hasTouch);
    await expect(html).toHaveClass(/\bdark\b/);
    expect(await page.evaluate(() => (window as unknown as { trocas: number }).trocas)).toBe(reduz ? 0 : 1);
    await semMarca();
    // A página (root) só esmaece inteira: fora ela, só se mexem as peças do próprio botão.
    const animado = await page.evaluate(() => (window as unknown as { animado: string[] }).animado);
    if (!reduz) expect(animado).toContain("::view-transition-new(root)");
    expect(animado.filter((a) => !/\((root|tema-(marcador|sol|lua))\)$/.test(a))).toEqual([]);

    // Três cliques seguidos, sem esperar a troca anterior: vale o último.
    const seguidos = page.getByRole("button", { name: /tema (claro|escuro)$/i }).filter({ visible: true });
    const umSo = (await seguidos.count()) === 1;
    for (const nome of ["claro", "escuro", "claro"] as const) await (umSo ? seguidos : botao(nome)).dispatchEvent("click");
    await expect(html).not.toHaveClass(/\bdark\b/);
    await semMarca();

    await apertar(botao("escuro"), hasTouch);
    await expect(html).toHaveClass(/\bdark\b/);
    await page.reload();
    await expect(html).toHaveClass(/\bdark\b/);
    expect(erros).toEqual([]);
  });
}

test("clicar no tema já ativo enquanto a troca anterior não terminou: vale o último clique", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/contato");
  await expect(page.getByRole("button", { name: "Tema escuro" }).filter({ visible: true })).toHaveAttribute("aria-pressed", "false");
  // Os dois cliques na mesma tarefa: a troca para o escuro ainda não rodou quando o claro (já ativo) é clicado.
  await page.evaluate(() => {
    const botao = (nome: string) => [...document.querySelectorAll<HTMLButtonElement>(`button[aria-label="${nome}"]`)].find((b) => b.checkVisibility())!;
    botao("Tema escuro").click();
    botao("Tema claro").click();
  });
  await expect(page.locator("html")).not.toHaveAttribute("data-trocando-tema");
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
});

test("botão redondo de tema: cada clique seguido alterna a partir do tema da vez anterior, e não do que estava na tela @responsivo", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/contato");
  // Antes de montar, o rótulo ainda é “Alternar tema”.
  test.skip((await page.getByRole("button", { name: /^(Alternar tema|Usar tema (claro|escuro))$/ }).filter({ visible: true }).count()) === 0, "o botão redondo é das telas estreitas");
  const redondo = page.getByRole("button", { name: /^Usar tema (claro|escuro)$/ }).filter({ visible: true });
  await expect(redondo.first()).toHaveAttribute("aria-label", "Usar tema escuro");
  const html = page.locator("html");
  // Claro → escuro, e o React já mostra o escuro.
  await redondo.first().dispatchEvent("click");
  await expect(redondo.first()).toHaveAttribute("aria-label", "Usar tema claro");
  // Mais dois na mesma tarefa: escuro → claro → escuro.
  await redondo.first().evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await expect(html).not.toHaveAttribute("data-trocando-tema");
  await expect(html).toHaveClass(/\bdark\b/);
});

test("clicar no tema que já está ativo guarda a escolha: depois, o aparelho não manda mais (E78)", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/contato");
  await page.getByRole("button", { name: "Tema claro" }).filter({ visible: true }).click();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
});

test("pelo teclado, no menu da conta: o tema troca animado, o menu continua aberto e o foco não sai do lugar", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await entrarComo(page, pessoas.adm, "/painel");
  await page.getByRole("button", { name: /^Sua conta: / }).press("Enter");
  const escuro = page.getByRole("menuitemradio", { name: "Tema escuro" });
  await expect(page.getByRole("menuitem", { name: "Editar perfil" })).toBeFocused();
  // Uma seta de cada vez, esperando o foco: no CI, a segunda chegava antes de o menu mover o foco.
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitemradio", { name: "Tema claro" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(escuro).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await expect(escuro).toBeFocused();
  await expect(escuro).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("html")).not.toHaveAttribute("data-trocando-tema");
});

test("submenu do site: clicar com o mouse em cima não fecha o que o mouse acabou de abrir", async ({ page }) => {
  await page.goto("/contato");
  const menu = page.getByRole("navigation", { name: "Principal" });
  for (const [grupo, item] of [["Notícias", "Comunicados"], ["Sindicato", "Diretoria"], ["Documentos", "Editais"]] as const) {
    const botao = menu.getByRole("button", { name: grupo });
    await botao.hover();
    await expect(botao).toHaveAttribute("aria-expanded", "true");
    await botao.click();
    await expect(botao).toHaveAttribute("aria-expanded", "true");
    await expect(menu.getByRole("link", { name: item })).toBeVisible();
  }
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  const reduz = reducedMotion === "reduce";

  test(`submenu do site: entra e sai ${reduz ? "só esmaecendo, com menos movimento pedido" : "descendo de leve"}`, async ({ page, baseURL }) => {
    await semAvisoDeCookies(page, baseURL);
    await page.emulateMedia({ reducedMotion });
    await anotarAnimacoes(page);
    await page.goto("/contato");
    const menu = page.getByRole("navigation", { name: "Principal" });
    // Pelo teclado: com o mouse parado em cima, o submenu abriria sozinho de novo depois do Esc.
    await menu.getByRole("button", { name: "Sindicato" }).press("Enter");
    const item = menu.getByRole("link", { name: "Diretoria" });
    await expect(item).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(item).toBeHidden();

    const todas = await vistas(page);
    const entrou = todas.find((v) => v.nome === "enter");
    expect(entrou).toBeDefined();
    expect(todas.some((v) => v.nome === "exit")).toBe(true);
    if (reduz) for (const v of todas) expect(v.transform).toMatch(PARADO);
    else expect(entrou!.transform).not.toMatch(PARADO);
  });

  test(`menu do celular: entra e sai esmaecendo, ${reduz ? "com menos movimento pedido, " : ""}e o grupo fechado sai do teclado @responsivo`, async ({ page, hasTouch, baseURL }) => {
    await semAvisoDeCookies(page, baseURL);
    await page.emulateMedia({ reducedMotion });
    await anotarAnimacoes(page);
    await page.goto("/contato");
    test.skip(!telaEstreita(page), "o menu do celular é das telas estreitas");

    await apertar(page.getByRole("button", { name: "Abrir menu" }), hasTouch);
    const menu = page.getByRole("dialog", { name: "Menu" });
    await expect(menu).toBeVisible();
    await expect.poll(() => entrada(page, "dialog")).toMatch(PARADO);

    const sindicato = menu.getByRole("button", { name: "Sindicato" });
    const diretoria = menu.getByRole("link", { name: "Diretoria" });
    await apertar(sindicato, hasTouch);
    await expect(diretoria).toBeVisible();
    await apertar(sindicato, hasTouch);
    await expect(diretoria).toBeHidden();
    // Fechado, o grupo não recebe o foco: do Sindicato, o Tab vai direto para o Documentos.
    await sindicato.focus();
    await page.keyboard.press("Tab");
    await expect(menu.getByRole("button", { name: "Documentos" })).toBeFocused();

    await apertar(menu.getByRole("button", { name: "Fechar menu" }), hasTouch);
    await expect(menu).toBeHidden();
    expect((await vistas(page)).some((v) => v.nome === "exit" && v.alvo === "dialog")).toBe(true);
    await expect(page.getByRole("button", { name: "Abrir menu" })).toBeFocused();
  });
}

test("submenu do site no toque e no teclado: o grupo abre e fecha, e Esc fecha @responsivo", async ({ page, hasTouch }) => {
  await page.goto("/contato");
  test.skip(telaEstreita(page), "nas telas estreitas, o menu é o do celular");
  const menu = page.getByRole("navigation", { name: "Principal" });
  const botao = menu.getByRole("button", { name: "Documentos" });
  const item = menu.getByRole("link", { name: "Editais" });

  if (hasTouch) {
    await botao.tap();
    await expect(item).toBeVisible();
    await botao.tap();
    await expect(item).toBeHidden();
  }
  await botao.press("Enter");
  await expect(item).toBeVisible();
  await botao.press("Enter");
  await expect(item).toBeHidden();
  await botao.press("Enter");
  await expect(item).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(item).toBeHidden();
  await expect(botao).toBeFocused();
});

test("espera visível: a aba tocada esmaece enquanto a página nova não chega", async ({ page, baseURL }) => {
  await semAvisoDeCookies(page, baseURL);
  const soltar = await segurarPaginaNova(page);
  await page.goto("/sindicato/instituicao");
  const aba = page.getByRole("navigation", { name: "Sindicato" }).getByRole("link", { name: "Diretoria" });
  await aba.click();
  await conferirEspera(aba);
  await soltar();
  await expect(page.getByRole("heading", { level: 1, name: "Diretoria" })).toBeVisible();
  await expect(aba.locator("[data-carregando]")).toHaveCount(0);
});

test("submenu do site: depois de um clique com o mouse, o clique sem ponteiro (leitor de tela, voz) volta a abrir e fechar", async ({ page }) => {
  await page.goto("/contato");
  const menu = page.getByRole("navigation", { name: "Principal" });
  const botao = menu.getByRole("button", { name: "Documentos" });
  await botao.hover();
  await botao.click();
  await expect(botao).toHaveAttribute("aria-expanded", "true");
  await page.mouse.move(0, 600);
  await expect(botao).toHaveAttribute("aria-expanded", "false");

  // O clique do leitor de tela no modo de navegação chega sem pointerdown antes.
  const clicarSemPonteiro = () => botao.dispatchEvent("click", { detail: 1 });
  await clicarSemPonteiro();
  await expect(botao).toHaveAttribute("aria-expanded", "true");
  await clicarSemPonteiro();
  await expect(botao).toHaveAttribute("aria-expanded", "false");
});
