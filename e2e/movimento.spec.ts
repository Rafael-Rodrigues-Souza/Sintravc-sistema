import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";

import { consultar } from "./banco";
import { semAvisoDeCookies } from "./dados-do-site";
import { apertar } from "./entrar";
import { conferirEspera, segurarPaginaNova } from "./espera";
import { conferirCartaoQueLevanta, destaqueDeslizando, destaqueEmbaixo, estiloDoMovimento, levantado } from "./movimento";
import { publicarNoticiaPelaTela } from "./noticias";
import { limparServicos, servicoNoBanco } from "./servicos";
import { carrosselComDois, conferirMovimentoDaHome, episodioNoAr, limparHome } from "./pagina-inicial";
import { assentar, entrarComo, entrarComoAdm, pessoas, semAnimacao, telaEstreita } from "./responsivo";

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

/** Esc e, logo em seguida, a saída para no meio: dá para ver o que a janela mostra enquanto sai. */
async function fecharEParar(page: Page) {
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
}
const seguirSaida = (page: Page) => page.evaluate(() => document.getAnimations().forEach((a) => a.play()));

test("sino: a aba escolhida continua marcada enquanto o painel sai, e abrir de novo mostra “Não lidas” @responsivo", async ({ page, hasTouch }) => {
  await entrarComoAdm(page, "/painel", { toque: hasTouch });
  const sino = page.getByRole("button", { name: /^Notificações/ }).filter({ visible: true });
  const painel = page.getByRole("dialog", { name: "Notificações" });
  const todas = painel.getByRole("button", { name: "Todas", exact: true });
  const naoLidas = painel.getByRole("button", { name: /^Não lidas/ });

  await apertar(sino, hasTouch);
  await apertar(todas, hasTouch);
  await expect(todas).toHaveAttribute("aria-pressed", "true");
  await fecharEParar(page);
  await expect(painel).toBeAttached();
  await expect(todas).toHaveAttribute("aria-pressed", "true");
  await seguirSaida(page);
  await expect(painel).toBeHidden();
  await expect(sino).toBeFocused();

  await apertar(sino, hasTouch);
  await expect(naoLidas).toHaveAttribute("aria-pressed", "true");
  await expect(todas).toHaveAttribute("aria-pressed", "false");
});

test("Novo serviço: o que foi digitado continua no painel enquanto ele sai, e abrir de novo começa em branco @responsivo", async ({ page, hasTouch }) => {
  await entrarComoAdm(page, "/painel/servicos", { toque: hasTouch });
  const novo = page.getByRole("button", { name: "Novo serviço" }).filter({ visible: true }).first();
  const formulario = page.getByRole("dialog", { name: "Novo serviço" });
  const nome = formulario.getByLabel("Nome *");

  await apertar(novo, hasTouch);
  await nome.fill("Serviço que não foi salvo");
  await fecharEParar(page);
  await expect(formulario).toBeAttached();
  await expect(nome).toHaveValue("Serviço que não foi salvo");
  await seguirSaida(page);
  await expect(formulario).toBeHidden();

  await apertar(novo, hasTouch);
  await expect(nome).toHaveValue("");
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  const reduz = reducedMotion === "reduce";
  test(`sino: o destaque da aba aparece no lugar ao abrir e ${reduz ? "pula sem deslizar, com menos movimento pedido" : "desliza ao trocar de aba"} @responsivo`, async ({ page, hasTouch }) => {
    await page.emulateMedia({ reducedMotion });
    await entrarComoAdm(page, "/painel", { toque: hasTouch });
    await apertar(page.getByRole("button", { name: /^Notificações/ }).filter({ visible: true }), hasTouch);
    const grupo = page.getByRole("dialog", { name: "Notificações" }).getByRole("group", { name: "Mostrar" });
    await expect(grupo).toBeVisible();
    expect(await destaqueDeslizando(grupo)).toBe(0);
    await semAnimacao(page);
    await destaqueEmbaixo(grupo, /^Não lidas/);

    await apertar(grupo.getByRole("button", { name: "Todas", exact: true }), hasTouch);
    expect(await destaqueDeslizando(grupo)).toBe(reduz ? 0 : 2);
    await semAnimacao(page);
    await destaqueEmbaixo(grupo, /^Todas$/);
  });
}

/** Quanto dura cada animação que começa a partir de agora, com o papel de quem anima: entrada e saída. */
async function anotarDuracoes(page: Page) {
  await page.evaluate(() => {
    const janela = window as unknown as { duracoes?: unknown[] };
    // Já anotando: só começa a lista de novo.
    if (janela.duracoes) return void (janela.duracoes.length = 0);
    const duracoes: { alvo: string; nome: string; ms: number }[] = [];
    Object.assign(window, { duracoes });
    document.addEventListener("animationstart", (evento) => {
      const alvo = evento.target as HTMLElement;
      const animacao = alvo.getAnimations().find((a) => a instanceof CSSAnimation && a.animationName === evento.animationName);
      if (animacao) duracoes.push({ alvo: alvo.getAttribute("role") ?? alvo.dataset.slot ?? alvo.tagName, nome: evento.animationName, ms: Number(animacao.effect!.getTiming().duration) });
    });
  });
}
const duracoes = (page: Page, alvo: string) =>
  page.evaluate((alvo) => (window as unknown as { duracoes: { alvo: string; nome: string; ms: number }[] }).duracoes.filter((d) => d.alvo === alvo), alvo);

test("janelas do painel: o painel lateral entra em 300 ms e sai em 200, a janela do meio entra em 200 e sai em 150, a busca do Ctrl K abre na hora, e o foco volta para quem abriu", async ({ page }) => {
  await entrarComoAdm(page, "/painel/servicos");
  await anotarDuracoes(page);

  const novo = page.getByRole("button", { name: "Novo serviço" }).first();
  await novo.click();
  await expect.poll(() => duracoes(page, "dialog")).toEqual([{ alvo: "dialog", nome: "enter", ms: 300 }]);
  await page.keyboard.press("Escape");
  await expect.poll(() => duracoes(page, "dialog")).toEqual([
    { alvo: "dialog", nome: "enter", ms: 300 },
    { alvo: "dialog", nome: "exit", ms: 200 },
  ]);
  await expect(page.getByRole("dialog", { name: "Novo serviço" })).toBeHidden();
  await expect(novo).toBeFocused();

  // A janela do meio da tela (a mesma do AlertDialog, `JANELA_CENTRAL`): Editar perfil, no menu da conta.
  await anotarDuracoes(page);
  const conta = page.getByRole("button", { name: /^Sua conta: / });
  await conta.click();
  await page.getByRole("menuitem", { name: "Editar perfil" }).click();
  await expect(page.getByRole("dialog", { name: "Editar perfil" })).toBeVisible();
  await expect.poll(() => duracoes(page, "dialog")).toEqual([{ alvo: "dialog", nome: "enter", ms: 200 }]);
  await page.keyboard.press("Escape");
  await expect.poll(() => duracoes(page, "dialog")).toEqual([
    { alvo: "dialog", nome: "enter", ms: 200 },
    { alvo: "dialog", nome: "exit", ms: 150 },
  ]);
  await expect(conta).toBeFocused();

  // Ctrl K: nada anima, nem o fundo.
  await anotarDuracoes(page);
  await page.keyboard.press("ControlOrMeta+k");
  const busca = page.getByRole("dialog", { name: "Buscar no painel" });
  await expect(busca).toBeVisible();
  await assentar(page);
  expect(await page.evaluate(() => (window as unknown as { duracoes: unknown[] }).duracoes)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(busca).toBeHidden();
});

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
  await expect(page.getByRole("menuitem", { name: "Alterar senha" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Trocar o aparelho das duas etapas" })).toBeFocused();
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

test("menu do celular: o item tocado esmaece e o menu só fecha quando a página nova chega (E88) @responsivo", async ({ page, hasTouch, baseURL }) => {
  await semAvisoDeCookies(page, baseURL);
  const soltar = await segurarPaginaNova(page);
  await page.goto("/contato");
  test.skip(!telaEstreita(page), "o menu do celular é das telas estreitas");
  const abrir = page.getByRole("button", { name: "Abrir menu" });
  const menu = page.getByRole("dialog", { name: "Menu" });

  // Do meio da página, por um item do submenu.
  await page.evaluate(() => scrollTo(0, 400));
  await apertar(abrir, hasTouch);
  await apertar(menu.getByRole("button", { name: "Sindicato" }), hasTouch);
  const item = menu.getByRole("link", { name: "Diretoria" });
  await expect(item).toHaveCSS("touch-action", "manipulation");
  await apertar(item, hasTouch);
  await conferirEspera(item);
  await expect(menu).toBeVisible();
  await soltar();
  await expect(page.getByRole("heading", { level: 1, name: "Diretoria" })).toBeVisible();
  await expect(menu).toBeHidden();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);

  // O item da página em que a pessoa já está só fecha o menu.
  await apertar(abrir, hasTouch);
  await apertar(menu.getByRole("link", { name: "Diretoria" }), hasTouch);
  await expect(menu).toBeHidden();

  // O Voltar troca a página e não reabre o menu.
  await page.goBack();
  await expect(page).toHaveURL(/\/contato$/);
  await expect(menu).toBeHidden();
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

/*
 * Cartões, listas e botões do resto do site (E83, #124): Notícias, a notícia aberta e Comunicados. As duas
 * notícias são publicadas pela tela (numa janela de computador, também nos aparelhos de toque); o
 * comunicado vai ao ar pelo banco, porque o que se testa aqui é só a página.
 */
type DadosDoMovimento = { noticia: string; comunicado: string; marca: number };

async function prepararTelasDoSite(browser: Browser, baseURL: string | undefined): Promise<DadosDoMovimento> {
  const marca = Date.now();
  const contexto = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 } });
  try {
    const painel = await contexto.newPage();
    await entrarComo(painel, pessoas.com, "/painel");
    const id = await publicarNoticiaPelaTela(painel, `Movimento e2e com fonte ${marca}`, {
      fonte: { titulo: `Fonte do movimento ${marca}`, url: "https://www.gov.br/trabalho" },
    });
    await publicarNoticiaPelaTela(painel, `Movimento e2e mais nova ${marca}`);
    const [{ slug } = { slug: "" }] = await consultar((sql) => sql<{ slug: string }[]>`select slug from conteudo where id = ${id!}`);
    const [{ id: comunicado } = { id: "" }] = await consultar(
      (sql) => sql<{ id: string }[]>`
        insert into comunicado (titulo, texto, link_url, inicio, fim, ordem_fila, estado, ja_publicado, publicado_em, criado_por, atualizado_por)
        values (${`Comunicado do movimento ${marca}`}, 'Texto do comunicado do movimento.', 'https://www.gov.br/trabalho',
          now() - interval '5 minutes', now() + interval '1 day', 0, 'publicado', true, now(), ${pessoas.com.id}, ${pessoas.com.id})
        returning id`,
    );
    return { noticia: `/noticias/${slug}`, comunicado, marca };
  } finally {
    await contexto.close();
  }
}

const tirarComunicado = (id: string) => consultar((sql) => sql`delete from comunicado where id = ${id} returning id`);

const cartaoDaGrade = (page: Page) => page.getByTestId("grade-noticias").locator("article").first();
const linhaDasMaisLidas = (page: Page) => page.getByRole("region", { name: "Mais lidas da semana" }).getByRole("link").first();
const cartaoDeComunicado = (page: Page) => page.getByRole("list", { name: "Comunicados no ar, na ordem da fila" }).locator("article").first();
const linhaDasRecentes = (page: Page) => page.getByRole("complementary", { name: /Notícias recentes/ }).getByRole("link").first();
const linhaDaFonte = (page: Page) => page.getByRole("region", { name: "Fontes e anexos" }).getByRole("link").first();
const cartaoDoLeiaTambem = (page: Page) => page.getByRole("region", { name: /Mais notícias/ }).getByRole("listitem").locator("article").first();

/** Passa o mouse e devolve o estilo depois da transição. */
async function comOMouse(page: Page, alvo: Locator) {
  await alvo.scrollIntoViewIfNeeded();
  await alvo.hover();
  await semAnimacao(page);
}
const corEDecoracao = (alvo: Locator) => alvo.evaluate((e) => ({ cor: getComputedStyle(e).color, linha: getComputedStyle(e).textDecorationLine }));
const andou = (alvo: Locator) => alvo.evaluate((e) => getComputedStyle(e).translate);

test("Notícias, notícia aberta e Comunicados: os cartões que são link levantam, as linhas andam e, no marinho, o título só ganha o sublinhado", async ({ page, browser, baseURL }) => {
  const dados = await prepararTelasDoSite(browser, baseURL);
  try {
    await semAvisoDeCookies(page, baseURL);
    await page.goto("/noticias");

    await conferirCartaoQueLevanta(page, cartaoDaGrade(page), false);

    // Destaque, sobre o marinho: levanta, e o título não muda de cor.
    const destaque = page.getByTestId("destaque");
    const tituloDoDestaque = destaque.getByRole("heading").getByRole("link");
    const antes = await corEDecoracao(tituloDoDestaque);
    await comOMouse(page, destaque);
    expect((await estiloDoMovimento(destaque)).sobe).toBe(levantado(6, false));
    expect(await corEDecoracao(tituloDoDestaque)).toEqual({ cor: antes.cor, linha: "underline" });

    // Mais lidas, sobre o marinho: a linha anda e o título só ganha o sublinhado.
    const lida = linhaDasMaisLidas(page);
    const tituloDaLida = lida.locator(".texto-titulo-card-pequeno");
    const corDaLida = (await corEDecoracao(tituloDaLida)).cor;
    await comOMouse(page, lida);
    expect(await andou(lida.locator(".mov-texto"))).toBe("4px");
    expect(await corEDecoracao(tituloDaLida)).toEqual({ cor: corDaLida, linha: "underline" });

    // A paginação não levanta.
    const paginacao = page.getByRole("navigation", { name: /paginação/i }).getByRole("link").first();
    if (await paginacao.isVisible()) {
      await comOMouse(page, paginacao);
      expect(await andou(paginacao)).toBe("none");
    }

    // Com menos movimento pedido, o cartão ganha a sombra sem sair do lugar.
    await page.mouse.move(0, 0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await conferirCartaoQueLevanta(page, cartaoDaGrade(page), true);
    await page.emulateMedia({ reducedMotion: "no-preference" });

    // Notícia aberta: a fonte anda, e o cartão do “Leia também” levanta.
    await page.goto(dados.noticia);
    await comOMouse(page, linhaDaFonte(page));
    expect(await andou(linhaDaFonte(page).locator(".mov-texto"))).toBe("4px");
    await conferirCartaoQueLevanta(page, cartaoDoLeiaTambem(page), false);

    // Comunicados: o cartão amarelo levanta, e a notícia recente anda.
    await page.goto("/comunicados");
    await conferirCartaoQueLevanta(page, cartaoDeComunicado(page), false);
    await comOMouse(page, linhaDasRecentes(page));
    expect(await andou(linhaDasRecentes(page).locator(".mov-texto"))).toBe("4px");
  } finally {
    await tirarComunicado(dados.comunicado);
  }
});

test("Comunicados: apertar o “Saiba mais” não encolhe nem abaixa o cartão; apertar o cartão encolhe", async ({ page, browser, baseURL }) => {
  const dados = await prepararTelasDoSite(browser, baseURL);
  try {
    await semAvisoDeCookies(page, baseURL);
    await page.goto("/comunicados");
    const cartao = cartaoDeComunicado(page);
    const escala = () => cartao.evaluate((e) => getComputedStyle(e).scale);

    await comOMouse(page, cartao.getByRole("link", { name: /Saiba mais/ }));
    await page.mouse.down();
    await semAnimacao(page);
    expect(await escala()).toBe("none");
    expect((await estiloDoMovimento(cartao)).sobe).toBe(levantado(6, false));
    // Solta fora do link, para não abrir a outra aba.
    await page.mouse.move(0, 0);
    await page.mouse.up();

    // O botão do título cobre o cartão inteiro (o after): apertar o cartão é apertar ele.
    await comOMouse(page, cartao.getByRole("button", { name: /ver em destaque/ }));
    await page.mouse.down();
    await semAnimacao(page);
    expect(await escala()).not.toBe("none");
    await page.mouse.move(0, 0);
    await page.mouse.up();
  } finally {
    await tirarComunicado(dados.comunicado);
  }
});

test("no toque, nada se desloca em Notícias, na notícia aberta e em Comunicados @responsivo", async ({ page, browser, baseURL, hasTouch }) => {
  test.skip(!hasTouch, "só nos aparelhos de toque");
  const dados = await prepararTelasDoSite(browser, baseURL);
  try {
    await semAvisoDeCookies(page, baseURL);
    const telas: [string, [string, (p: Page) => Locator, (l: Locator) => Locator][]][] = [
      [
        "/noticias",
        [
          ["cartão da grade", cartaoDaGrade, (l) => l],
          ["Destaque", (p) => p.getByTestId("destaque"), (l) => l],
          ["Mais lidas", linhaDasMaisLidas, (l) => l.locator(".mov-texto")],
        ],
      ],
      [
        dados.noticia,
        [
          ["fonte", linhaDaFonte, (l) => l.locator(".mov-texto")],
          ["Leia também", cartaoDoLeiaTambem, (l) => l],
        ],
      ],
      [
        "/comunicados",
        [
          ["comunicado", cartaoDeComunicado, (l) => l],
          ["notícia recente", linhaDasRecentes, (l) => l.locator(".mov-texto")],
        ],
      ],
      ["/contato", [["rede", redeDoContato, (l) => l]]],
      ["/pagina-que-nao-existe-movimento", [["Voltar ao início", (p) => p.getByRole("link", { name: "Voltar ao início" }), (l) => l]]],
    ];
    for (const [endereco, alvos] of telas) {
      await page.goto(endereco);
      for (const [nome, achar, quemAnda] of alvos) {
        await comOMouse(page, achar(page));
        expect(await andou(quemAnda(achar(page))), `${nome} em ${endereco}`).toBe("none");
      }
    }
  } finally {
    await tirarComunicado(dados.comunicado);
  }
});

const redeDoContato = (page: Page) => page.locator("main .area-do-cartao > .cartao-interativo").first();
const MARCA_MOVIMENTO = " (movimento e2e)";

test("Rádio, Benefícios, Contato e 404: o episódio e a rede levantam; nos cartões parados, o botão de dentro responde", async ({ page, baseURL }) => {
  const marca = Date.now();
  const episodio = await episodioNoAr(`Episódio do movimento ${marca}`);
  const servico = await servicoNoBanco({ nome: `Serviço do movimento${MARCA_MOVIMENTO}` });
  try {
    await semAvisoDeCookies(page, baseURL);

    // Rádio: o cartão do episódio levanta (pedido do Rafael na #124), e a capa e o botão de tocar respondem junto,
    // mesmo com o mouse no texto, longe da capa.
    await page.goto("/radio-chofer");
    const cartao = page.getByTestId("cartao-episodio").filter({ hasText: `Episódio do movimento ${marca}` });
    await conferirCartaoQueLevanta(page, cartao, false);
    await semAnimacao(page);
    const botaoDeTocar = cartao.getByRole("button");
    expect(await botaoDeTocar.locator("img.mov-foto").evaluate((e) => getComputedStyle(e).scale)).toBe("1.05");
    expect(await botaoDeTocar.locator("img.mov-icone").evaluate((e) => getComputedStyle(e).scale)).toBe("1.08");

    // Benefícios: o cartão do serviço fica parado, e o botão do topo levanta.
    await page.goto("/sindicato/beneficios");
    const cartaoDoServico = page.locator(`#servico-${servico}`);
    await comOMouse(page, cartaoDoServico);
    expect(await andou(cartaoDoServico)).toBe("none");
    const filiar = page.getByRole("link", { name: "Filiar-se pelo WhatsApp (abre em nova aba)" });
    await comOMouse(page, filiar);
    expect(await andou(filiar)).toBe(levantado(2, false));

    // Contato: a rede, sobre o marinho, levanta, e o nome não muda de cor.
    await page.goto("/contato");
    const nome = redeDoContato(page).locator(".font-bold");
    const cor = await nome.evaluate((e) => getComputedStyle(e).color);
    await conferirCartaoQueLevanta(page, redeDoContato(page), false);
    expect(await nome.evaluate((e) => getComputedStyle(e).color)).toBe(cor);

    // 404 com a moldura do site: o botão levanta.
    await page.goto("/pagina-que-nao-existe-movimento");
    const voltar = page.getByRole("link", { name: "Voltar ao início" });
    await comOMouse(page, voltar);
    expect(await andou(voltar)).toBe(levantado(2, false));
  } finally {
    await consultar((sql) => sql`delete from episodio where id = ${episodio} returning id`);
    await limparServicos(MARCA_MOVIMENTO);
  }
});
