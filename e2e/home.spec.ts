import { readFileSync } from "node:fs";

import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";

import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { RESPONSIVO } from "../playwright.config";
import { ALTURA_DO_CARROSSEL } from "../src/components/site/home/altura-do-carrossel";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { publicarNoticiaPelaTela } from "./noticias";
import { apagarNoticiaComCapa, carrosselComDois, carrosselMisturado, episodioNoAr, limparHome, ordemNaHome } from "./pagina-inicial";
import { consultar } from "./banco";
import { assentar, entrarComo, semAnimacao, semRolagemLateral } from "./responsivo";

/**
 * Home pública (US01, RF01, RN41, P6, E62, E63): carrossel com Anterior, Próximo, traços, teclado e
 * “reduzir movimento”, acesso rápido sem “Agendar”, últimas notícias com o seletor, último programa
 * e os contadores das redes.
 */

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "com", PessoaDeTeste>;
const PROGRAMA = "A voz dos rodoviários de Conquista";

/** A altura que o carrossel deve ter numa janela desta altura, com o topo nesta posição (ALTURA_DO_CARROSSEL). */
function alturaEsperada(janela: number, topo: number) {
  const { minimo, maximo, sobra } = ALTURA_DO_CARROSSEL;
  return Math.min(maximo, Math.max(minimo, janela - topo - sobra));
}

const carrossel = (page: Page) => page.getByTestId("carrossel-home");
const ativo = (page: Page) => page.locator("[data-testid=slide-home][data-ativo]");
/** O traço do slide N (1, 2…): o atual tem aria-current. */
const traco = (page: Page, n: number, total: number) => carrossel(page).getByRole("button", { name: `Ir para o destaque ${n} de ${total}` });

test.beforeEach(limparHome);
test.afterAll(limparHome);

test("CA-US01.3 · sem conexão, a Home não tem “Agendar”; o acesso rápido leva a Acordos, Benefícios, Editais e WhatsApp", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /SINTRAVC/ })).toBeAttached();
  await expect(page.getByRole("link", { name: /Agendar/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Agendar/ })).toHaveCount(0);

  const atalhos = page.getByTestId("acesso-rapido").getByRole("link");
  await expect(atalhos).toHaveCount(4);
  await expect(atalhos.nth(0)).toHaveAttribute("href", "/documentos/acordos-coletivos");
  await expect(atalhos.nth(1)).toHaveAttribute("href", "/sindicato/beneficios");
  await expect(atalhos.nth(2)).toHaveAttribute("href", "/documentos/editais");
  await expect(atalhos.nth(3)).toHaveAttribute("href", /^https:\/\/wa\.me\/55\d+$/);
  await expect(atalhos.nth(3)).toHaveAttribute("target", "_blank");

  // Sem destaque no ar além do seed, o carrossel mostra o programa, sem controles.
  expect(await ordemNaHome(page)).toEqual([PROGRAMA]);
  await expect(carrossel(page).getByRole("button", { name: "Próximo destaque" })).toHaveCount(0);
});

test("carrossel (E80): troca sozinho, para com o mouse em cima, e volta a trocar depois das setas e dos traços; o teclado para de vez; sem botão Pausar", async ({ page }) => {
  const episodio = `Home e2e carrossel ${Date.now()}`;
  await carrosselComDois(episodio);
  await page.clock.install();
  await page.goto("/");
  await expect(ativo(page)).toContainText(PROGRAMA);
  await expect(traco(page, 1, 2)).toHaveAttribute("aria-current", "true");
  await expect(carrossel(page)).toHaveAttribute("data-movimento", "normal");
  await expect(carrossel(page).getByRole("button", { name: /Pausar|Continuar/ })).toHaveCount(0);

  // Troca sozinho depois do tempo do parâmetro (8 s).
  await page.mouse.move(0, 0);
  await page.clock.runFor(8_500);
  await expect(ativo(page)).toContainText(episodio);
  await expect(traco(page, 2, 2)).toHaveAttribute("aria-current", "true");

  // Com o mouse em cima, não troca; ao sair, volta a trocar.
  await carrossel(page).getByRole("heading", { level: 2 }).filter({ visible: true }).hover();
  await page.clock.runFor(20_000);
  await expect(ativo(page)).toContainText(episodio);
  await page.mouse.move(0, 0);
  await page.clock.runFor(8_500);
  await expect(ativo(page)).toContainText(PROGRAMA);

  // A seta com o mouse passa o slide e o relógio recomeça do zero: o escolhido fica os 8 s inteiros.
  await page.clock.runFor(5_000);
  await carrossel(page).getByRole("button", { name: "Próximo destaque" }).click();
  await expect(ativo(page)).toContainText(episodio);
  await page.mouse.move(0, 0);
  await page.clock.runFor(5_000);
  await expect(ativo(page)).toContainText(episodio);
  await page.clock.runFor(3_500);
  await expect(ativo(page)).toContainText(PROGRAMA);

  // O traço leva ao slide e depois volta a trocar sozinho.
  await traco(page, 2, 2).click();
  await expect(ativo(page)).toContainText(episodio);
  await page.mouse.move(0, 0);
  await page.clock.runFor(8_500);
  await expect(ativo(page)).toContainText(PROGRAMA);

  // ← e → com o foco dentro passam o slide e param a troca de vez, mesmo com o foco fora depois (padrão do W3C).
  await carrossel(page).getByRole("button", { name: "Próximo destaque" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(ativo(page)).toContainText(episodio);
  await page.keyboard.press("ArrowLeft");
  await expect(ativo(page)).toContainText(PROGRAMA);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("Destaque 2 de 2")).toBeAttached();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.clock.runFor(30_000);
  await expect(ativo(page)).toContainText(episodio);
});

test("carrossel (E80): Enter na seta também para a troca de vez", async ({ page }) => {
  await carrosselComDois(`Home e2e enter ${Date.now()}`);
  await page.clock.install();
  await page.goto("/");
  await expect(carrossel(page)).toHaveAttribute("data-movimento", "normal");
  await page.mouse.move(0, 0);
  await carrossel(page).getByRole("button", { name: "Próximo destaque" }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(ativo(page)).toContainText(PROGRAMA);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.clock.runFor(30_000);
  await expect(ativo(page)).toContainText(PROGRAMA);
});

test("com “reduzir movimento”, não troca sozinho", async ({ browser }) => {
  const episodio = `Home e2e reduzir ${Date.now()}`;
  await carrosselComDois(episodio);
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    const contexto = await browser.newContext({ reducedMotion });
    const page = await contexto.newPage();
    await page.clock.install();
    await page.goto("/");
    await expect(carrossel(page)).toHaveAttribute("data-movimento", reducedMotion === "reduce" ? "reduzido" : "normal");
    // Uma troca (8 s): sem a preferência, vai ao episódio; com ela, fica no programa.
    await page.clock.runFor(8_500);
    await expect(ativo(page)).toContainText(reducedMotion === "reduce" ? PROGRAMA : episodio);
    await contexto.close();
  }
});

test("os 4 tipos publicados aparecem no site: notícia com capa, episódio, programa e Chamadas para Filie-se e Benefícios (E62, E63)", async ({ page }) => {
  const noticia = `Home e2e misto ${Date.now()}`;
  const episodio = `Home e2e episódio misto ${Date.now()}`;
  await entrarComo(page, pessoas.com, "/painel");
  await publicarNoticiaPelaTela(page, noticia, { capa: "Assembleia na sede, foto de teste" });
  try {
    const [linha] = await consultar((sql) => sql<{ id: string }[]>`select id from conteudo where titulo = ${noticia}`);
    await conferirOsQuatroTipos(page, noticia, linha!.id, episodio);
  } finally {
    await limparHome();
    await apagarNoticiaComCapa(noticia);
  }
});

async function conferirOsQuatroTipos(page: Page, noticia: string, noticiaId: string, episodio: string) {
  const chamadas = await carrosselMisturado({ noticiaId, episodioId: await episodioNoAr(episodio) });

  await page.goto("/");
  expect(await ordemNaHome(page)).toEqual([noticia, episodio, PROGRAMA, chamadas[0]!.frase, chamadas[1]!.frase]);
  await expect(carrossel(page).getByTestId("tracos-carrossel").getByRole("button")).toHaveCount(5);

  await traco(page, 1, 5).click();
  await expect(ativo(page).getByRole("link", { name: /Ler notícia/ })).toBeVisible();
  await traco(page, 4, 5).click();
  await expect(ativo(page).getByRole("img", { name: "Foto de teste 1" })).toBeAttached();
  const filiacao = ativo(page).getByRole("link", { name: /Filie-se/ });
  await expect(filiacao).toHaveAttribute("href", /^https:\/\/wa\.me\/55\d+/);
  await expect(filiacao).toHaveAttribute("target", "_blank");
  await traco(page, 5, 5).click();
  await expect(ativo(page).getByRole("link", { name: /Ver benefícios/ })).toHaveAttribute("href", "/sindicato/beneficios");
}

test("a seção do carrossel ocupa a tela abaixo do topo, com uma sobra para o começo da próxima seção (E63)", async ({ page }) => {
  await carrosselComDois(`Home e2e altura ${Date.now()}`);
  for (const perfil of [RESPONSIVO.perfis.computador, RESPONSIVO.perfis.notebook]) {
    const altura = perfil.altura;
    await page.setViewportSize({ width: perfil.largura, height: altura });
    await page.goto("/");
    await expect(carrossel(page)).toHaveAttribute("data-movimento", /./);
    const caixa = (await carrossel(page).boundingBox())!;
    // Vai até a sobra antes do fim da janela (até o máximo): o começo da próxima seção aparece.
    const fim = Math.round(caixa.y + caixa.height);
    const topo = Math.round(caixa.y);
    expect(Math.abs(fim - (topo + alturaEsperada(altura, topo)))).toBeLessThanOrEqual(2);
    expect(fim).toBeLessThan(altura);
  }
});

/**
 * A altura do carrossel em cada quadro, desde que ele aparece: mais de uma medida é um pulo
 * da página na frente da pessoa.
 */
function medirAlturas() {
  const alturas: number[] = [];
  Object.assign(window, { alturas });
  const medir = () => {
    const altura = document.querySelector("[data-testid=carrossel-home]")?.getBoundingClientRect().height;
    if (altura && Math.abs(altura - (alturas.at(-1) ?? 0)) > 1) alturas.push(altura);
    requestAnimationFrame(medir);
  };
  requestAnimationFrame(medir);
}
const alturas = (page: Page) => page.evaluate(() => (window as unknown as { alturas: number[] }).alturas);

const TITULO_LONGO = "Home e2e faixa: assembleia geral na sede do sindicato, nesta sexta-feira, para votar a proposta das empresas e o calendário de lutas";

/** Um comunicado no ar, direto no banco (o fluxo pela tela tem os próprios e2e, em comunicados.spec). */
async function comunicadoNoAr() {
  await consultar(
    (sql) => sql`
      insert into comunicado (titulo, texto, ordem_fila, inicio, fim, estado, ja_publicado, criado_por, atualizado_por)
      select ${TITULO_LONGO}, 'Texto de teste.', 1, now() - interval '1 hour', now() + interval '1 day', 'publicado', true, id, id
      from pessoa_equipe where perfil = 'COM' order by criado_em limit 1 returning id`,
  );
}
const tirarComunicado = () => consultar((sql) => sql`delete from comunicado where titulo = ${TITULO_LONGO} returning id`);

for (const comFaixa of [false, true]) {
  test(`a Home abre com o carrossel já na altura final, sem pular, ${comFaixa ? "com a faixa de comunicado de título longo" : "sem faixa de comunicado"} @responsivo`, async ({ page }) => {
    if (comFaixa) await comunicadoNoAr();
    try {
      await page.addInitScript(medirAlturas);
      await page.goto("/");
      await expect(page.getByTestId("faixa-comunicado")).toHaveCount(comFaixa ? 1 : 0);
      await expect(carrossel(page)).toHaveAttribute("data-movimento", /./);
      await page.waitForLoadState("load");
      await assentar(page);
      expect(await alturas(page)).toHaveLength(1);
    } finally {
      await tirarComunicado();
    }
  });
}

/** Onde o carrossel deve terminar, com o topo em que ele está agora. */
async function alturaCerta(page: Page) {
  await expect(async () => {
    const caixa = (await carrossel(page).boundingBox())!;
    const topo = caixa.y + (await page.evaluate(() => scrollY));
    expect(Math.abs(caixa.height - alturaEsperada(page.viewportSize()!.height, topo))).toBeLessThanOrEqual(2);
  }).toPass({ timeout: 5_000 });
}

test("a altura do carrossel continua certa com a fonte atrasada, ao fechar a faixa e ao chegar por um link do site, sem pulo na chegada (E83)", async ({ page }) => {
  await comunicadoNoAr();
  try {
    const { largura, altura } = RESPONSIVO.perfis.computador;
    await page.setViewportSize({ width: largura, height: altura });
    let soltar!: () => void;
    const atraso = new Promise<void>((ok) => (soltar = ok));
    let fontes = 0;
    await page.route(/\.woff2/, async (rota) => {
      fontes++;
      await atraso;
      await rota.continue();
    });
    await page.goto("/", { waitUntil: "commit" });
    await expect(carrossel(page)).toHaveAttribute("data-movimento", /./);
    await alturaCerta(page);
    expect(fontes, "o teste precisa ter atrasado alguma fonte").toBeGreaterThan(0);
    soltar();
    await page.evaluate(() => document.fonts.ready.then(() => null));
    await assentar(page);
    await alturaCerta(page);

    const antes = (await carrossel(page).boundingBox())!.y;
    await page.getByRole("button", { name: "Fechar comunicado" }).click();
    await expect(page.getByTestId("faixa-comunicado")).toHaveCount(0);
    expect((await carrossel(page).boundingBox())!.y).toBeLessThan(antes);
    await alturaCerta(page);

    // Por um link do site, sem recarregar: o script da moldura não roda de novo, e quem mede é o carrossel.
    await page.goto("/contato");
    await page.evaluate(medirAlturas);
    await page.getByRole("banner").getByRole("link", { name: /SINTRAVC/ }).first().click();
    await expect(carrossel(page)).toHaveAttribute("data-movimento", /./);
    await assentar(page);
    expect(await alturas(page)).toHaveLength(1);
    await alturaCerta(page);
  } finally {
    await tirarComunicado();
  }
});

test("sem JavaScript, o carrossel fica com a reserva fixa do topo (E83)", async ({ browser }) => {
  const contexto = await browser.newContext({ javaScriptEnabled: false, viewport: { width: RESPONSIVO.perfis.computador.largura, height: RESPONSIVO.perfis.computador.altura } });
  try {
    const page = await contexto.newPage();
    await page.goto("/");
    const esperada = alturaEsperada(page.viewportSize()!.height, ALTURA_DO_CARROSSEL.reservaDoTopo);
    expect(Math.abs((await carrossel(page).boundingBox())!.height - esperada)).toBeLessThanOrEqual(2);
  } finally {
    await contexto.close();
  }
});

test("ao abrir, o primeiro slide não anima e a foto dele carrega logo; a capa do último programa, no meio da página, só ao chegar perto", async ({ page }) => {
  await carrosselComDois(`Home e2e abrir ${Date.now()}`);
  await page.addInitScript(() => {
    const iniciadas: string[] = [];
    Object.assign(window, { iniciadas });
    document.addEventListener("transitionrun", (e) => {
      if ((e.target as Element).closest("[data-testid=slide-home]")) iniciadas.push(e.propertyName);
    });
  });
  await page.goto("/");
  await expect(carrossel(page)).toHaveAttribute("data-movimento", "normal");
  await assentar(page);
  const iniciadas = () => page.evaluate(() => (window as unknown as { iniciadas: string[] }).iniciadas);
  expect(await iniciadas()).toEqual([]);
  const foto = ativo(page).locator("img").first();
  await expect(foto).toHaveAttribute("loading", "eager");
  await expect(foto).toHaveAttribute("fetchpriority", "high");
  await expect(page.getByRole("region", { name: "Último programa" }).locator("img").first()).toHaveAttribute("loading", "lazy");
  // Na troca, sim: a foto assenta e o texto sobe.
  await traco(page, 2, 2).click();
  await expect.poll(iniciadas).toEqual(expect.arrayContaining(["scale", "translate"]));
});

/** Os endereços (src e srcset) da foto do primeiro slide, lidos numa aba à parte, para a aba do teste começar sem cache. */
async function fotoDoPrimeiro(browser: Browser, baseURL: string | undefined) {
  const contexto = await browser.newContext({ baseURL });
  try {
    const page = await contexto.newPage();
    await page.goto("/");
    return await page
      .getByTestId("slide-home")
      .first()
      .locator("img")
      .evaluate((i: HTMLImageElement) => [
        i.src,
        ...i.srcset
          .split(",")
          .map((c) => c.trim().split(" ")[0])
          .filter((c): c is string => !!c)
          .map((c) => new URL(c, location.href).href),
      ]);
  } finally {
    await contexto.close();
  }
}

const fotoDoSlide = (page: Page, n: number) => page.getByTestId("slide-home").nth(n - 1).locator("img");
const chegou = (foto: Locator) => expect.poll(() => foto.evaluate((i: HTMLImageElement) => !!i.currentSrc && i.complete)).toBe(true);

test.describe("carrossel: as fotos dos outros slides esperam a do primeiro (E87)", () => {
  test.beforeEach(async () => {
    await carrosselComDois(`Home e2e fotos ${Date.now()}`);
  });

  test("enquanto a foto do primeiro não chega, a do segundo não baixa; quando chega, baixa", async ({ page, browser, baseURL }) => {
    const primeira = await fotoDoPrimeiro(browser, baseURL);
    let soltar!: () => void;
    const segura = new Promise<void>((r) => (soltar = r));
    let avisarPedida!: () => void;
    const pedida = new Promise<void>((r) => (avisarPedida = r));
    await page.route((u) => primeira.includes(u.href), async (rota) => {
      avisarPedida();
      await segura;
      await rota.continue();
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await pedida;
    // O data-movimento sai do mesmo commit dos efeitos que liberariam as outras fotos: depois dele, sem espera, a
    // foto do segundo já teria endereço se não esperasse a do primeiro.
    await expect(carrossel(page)).toHaveAttribute("data-movimento", "normal");
    await expect(fotoDoSlide(page, 2)).not.toHaveAttribute("src");
    await expect(fotoDoSlide(page, 2)).not.toHaveAttribute("srcset");

    soltar();
    await chegou(fotoDoSlide(page, 1));
    await expect(fotoDoSlide(page, 2)).toHaveAttribute("src", /./);
    await chegou(fotoDoSlide(page, 2));
  });

  test("se a foto do primeiro falha, a do segundo baixa mesmo assim", async ({ page, browser, baseURL }) => {
    const primeira = await fotoDoPrimeiro(browser, baseURL);
    await page.route((u) => primeira.includes(u.href), (rota) => rota.abort());
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(fotoDoSlide(page, 2)).toHaveAttribute("src", /./);
    await chegou(fotoDoSlide(page, 2));
  });

  test("se a foto do primeiro chega antes de a página ficar pronta, a do segundo baixa mesmo assim", async ({ page }) => {
    // Segura o JavaScript até a foto do primeiro terminar: o onLoad dela acontece antes de o React estar na página.
    // Sem .catch: se a foto não terminar antes, o JavaScript não chega e o teste falha, em vez de passar pelo onLoad.
    await page.route(/\/_next\/static\/chunks\/.+\.js$/, async (rota) => {
      await page.waitForFunction(() => (document.querySelector("[data-testid=slide-home] img") as HTMLImageElement | null)?.complete === true);
      await rota.continue();
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(carrossel(page)).toHaveAttribute("data-movimento", "normal");
    await expect(fotoDoSlide(page, 2)).toHaveAttribute("src", /./);
    await chegou(fotoDoSlide(page, 2));
  });

  test("o slide escolhido antes de a foto do primeiro chegar baixa a sua na hora e não a perde ao sair", async ({ page, browser, baseURL }) => {
    const primeira = await fotoDoPrimeiro(browser, baseURL);
    await page.route((u) => primeira.includes(u.href), () => {
      // Nunca responde: a foto do primeiro fica pendente o teste todo.
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(carrossel(page)).toHaveAttribute("data-movimento", "normal");
    await traco(page, 2, 2).click();
    await expect(ativo(page)).toHaveAttribute("aria-label", "2 de 2");
    await chegou(fotoDoSlide(page, 2));
    expect(await fotoDoSlide(page, 1).evaluate((i: HTMLImageElement) => i.complete)).toBe(false);
    // De volta ao primeiro, a foto do segundo fica: ele ainda esmaece e não precisa baixar de novo.
    await traco(page, 1, 2).click();
    await expect(ativo(page)).toHaveAttribute("aria-label", "1 de 2");
    await expect(fotoDoSlide(page, 2)).toHaveAttribute("src", /./);
  });

  test("na troca sozinha, a foto do próximo slide já chegou: não pisca", async ({ page }) => {
    await page.clock.install();
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(carrossel(page)).toHaveAttribute("data-movimento", "normal");
    await page.mouse.move(0, 0);
    // Antes de o relógio andar até a troca, a do próximo já baixou.
    await chegou(fotoDoSlide(page, 2));
    await page.clock.runFor(8_500);
    await expect(ativo(page)).toHaveAttribute("aria-label", "2 de 2");
  });
});

test("carrossel: o degradê cobre a foto também no meio da troca (a logo da capa do Rádio não aparece)", async ({ page }) => {
  await carrosselComDois(`Home e2e degradê ${Date.now()}`);
  await page.goto("/");
  await expect(carrossel(page)).toHaveAttribute("data-movimento", "normal");
  // Só a foto e o degradê: o texto esmaece de propósito.
  await page.addStyleTag({ content: "[data-testid=slide-home] > :not(img, [aria-hidden]) { visibility: hidden !important; }" });
  const caixa = (await carrossel(page).boundingBox())!;
  // O canto de cima, do lado do texto: ali o degradê é sólido, e a capa do programa tem a logo.
  const canto = async () =>
    sharp(await page.screenshot({ clip: { x: 0, y: caixa.y, width: caixa.width * 0.2, height: 120 } })).greyscale().raw().toBuffer();
  const parado = await canto();
  await traco(page, 2, 2).click();
  // Congela no meio da troca, com o slide do programa já esmaecendo.
  await page.evaluate(() => {
    for (const a of document.getAnimations()) {
      a.pause();
      a.currentTime = 60;
    }
  });
  const noMeio = await canto();
  const maior = noMeio.reduce((m, v, i) => Math.max(m, Math.abs(v - parado[i]!)), 0);
  expect(maior).toBeLessThanOrEqual(4);
});

test("sem a lista “Em destaque” (E63); últimas notícias com o seletor de categoria", async ({ page }) => {
  const noticia = `Home e2e última ${Date.now()}`;
  await entrarComo(page, pessoas.com, "/painel");
  await publicarNoticiaPelaTela(page, noticia, { categoria: "Esportes" });

  await page.goto("/");
  await expect(page.getByTestId("lista-em-destaque")).toHaveCount(0);
  await expect(page.getByText("Em destaque", { exact: true })).toHaveCount(0);
  const ultimas = page.getByTestId("ultimas-noticias");
  await expect(ultimas.getByRole("article").first()).toContainText(noticia);

  const seletor = page.getByLabel("Categoria", { exact: true });
  await expect(seletor.locator("option").first()).toHaveText(/^Todas as categorias \(\d+\)$/);
  const outra = (await seletor.locator("option").allTextContents()).find((o) => !/^(Todas as categorias|Esportes) /.test(o));
  if (outra) {
    await seletor.selectOption({ label: outra });
    await expect(page).toHaveURL(/\?categoria=/);
    await expect(page.getByTestId("ultimas-noticias")).not.toContainText(noticia);
  }
  await page.getByLabel("Categoria", { exact: true }).selectOption({ label: (await page.getByLabel("Categoria", { exact: true }).locator("option", { hasText: /^Esportes/ }).innerText()).trim() });
  await expect(page).toHaveURL(/\?categoria=esportes/);
  await expect(page.getByTestId("ultimas-noticias").getByRole("article").first()).toContainText(noticia);
  await expect(page.getByRole("link", { name: "Ver todas as notícias" }).filter({ visible: true })).toHaveAttribute("href", "/noticias?categoria=esportes");
});

test("contadores das redes vêm da ConfigSite (P6): sem número, a linha some", async ({ page }) => {
  test.setTimeout(240_000);
  const [antes] = await consultar((sql) => sql<{ dados: Record<string, unknown> }[]>`select dados from config_site where id = 'site'`);
  try {
    await consultar(
      (sql) => sql`
        update config_site set dados = jsonb_set(jsonb_set(dados, '{contadores}', '{"instagram": null, "youtube": 980, "canalWhatsapp": 1234}'::jsonb),
          '{redes,canalWhatsapp}', '"https://whatsapp.com/channel/0029VaTeste"'::jsonb)
        where id = 'site' returning id`,
    );
    // A ConfigSite tem cache de até 1 minuto (RN43): espera o site ler de novo.
    await expect
      .poll(
        async () => {
          await page.goto("/");
          return page.getByTestId("contador-canalWhatsapp").count();
        },
        { timeout: 90_000, intervals: [5_000] },
      )
      .toBe(1);
    await expect(page.getByTestId("contador-canalWhatsapp")).toHaveText("1.234 rodoviários já recebem os avisos por aqui");
    await expect(page.getByTestId("contador-youtube")).toHaveText("980 inscritos");
    await expect(page.getByTestId("contador-instagram")).toHaveCount(0);
  } finally {
    await consultar((sql) => sql`update config_site set dados = ${sql.json(antes!.dados as never)} where id = 'site' returning id`);
    // Só termina quando o site já leu a ConfigSite devolvida: senão o canal de teste vaza para o próximo spec.
    await expect
      .poll(
        async () => {
          await page.goto("/");
          return page.getByTestId("contador-canalWhatsapp").count();
        },
        { timeout: 90_000, intervals: [5_000] },
      )
      .toBe(0);
  }
});

test("último programa: nada vai ao Google antes do clique no player", async ({ page }) => {
  const episodio = `Home e2e player ${Date.now()}`;
  await episodioNoAr(episodio);
  const pedidos: string[] = [];
  page.on("request", (r) => pedidos.push(new URL(r.url()).hostname));
  await page.goto("/");
  const secao = page.getByRole("region", { name: "Último programa" });
  await expect(secao).toContainText(episodio);
  await expect(secao.getByTestId("ao-vivo-home")).toBeVisible();
  expect(pedidos.filter((h) => /youtube|ytimg|google/.test(h))).toEqual([]);

  await secao.getByRole("button", { name: new RegExp(`Ouvir agora: Ep\\. \\d+ — ${episodio}`) }).click();
  await expect(secao.getByTestId("player-youtube")).toBeVisible();
});

test.describe("Home no celular e no tablet", { tag: "@responsivo" }, () => {
  test("carrossel com deslize que volta a trocar, pausa só com o dedo pressionado (E80), seções sem rolagem lateral e alvos de toque", async ({ page, hasTouch }) => {
    const episodio = `Home e2e toque ${Date.now()}`;
    await carrosselComDois(episodio);
    await page.clock.install();
    await page.goto("/");
    await expect(ativo(page)).toContainText(PROGRAMA);
    await expect(carrossel(page)).toHaveAttribute("data-movimento", "normal");
    await semRolagemLateral(page);

    if (hasTouch) {
      const cdp = await page.context().newCDPSession(page);
      const meio = async () => {
        const caixa = (await ativo(page).getByRole("heading", { level: 2 }).boundingBox())!;
        return { x: caixa.x + caixa.width / 2, y: caixa.y + caixa.height / 2 };
      };
      const tocar = (type: "touchStart" | "touchEnd", ponto?: { x: number; y: number }) =>
        cdp.send("Input.dispatchTouchEvent", { type, touchPoints: ponto ? [ponto] : [] });

      // Deslize: passa ao episódio e, 8 s depois, volta a trocar sozinho.
      const de = await meio();
      await tocar("touchStart", de);
      for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: de.x - (150 * i) / 8, y: de.y }] });
      await page.waitForTimeout(150);
      await tocar("touchEnd");
      await expect(ativo(page)).toContainText(episodio);
      await page.clock.runFor(8_500);
      await expect(ativo(page)).toContainText(PROGRAMA);

      // Dedo pressionado em cima do slide: não troca. Soltou, conta do zero.
      await tocar("touchStart", await meio());
      await page.clock.runFor(20_000);
      await expect(ativo(page)).toContainText(PROGRAMA);
      await tocar("touchEnd");
      await page.clock.runFor(5_000);
      await expect(ativo(page)).toContainText(PROGRAMA);
      await page.clock.runFor(3_500);
      await expect(ativo(page)).toContainText(episodio);

      // Um toque rápido não deixa o carrossel pausado.
      await tocar("touchStart", await meio());
      await tocar("touchEnd");
      await page.clock.runFor(8_500);
      await expect(ativo(page)).toContainText(PROGRAMA);

      await semAnimacao(page);
      // Só a Home: a barra e o rodapé têm os próprios e2e (site-estrutura).
      const pequenos = await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: "main" });
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }
  });
});
