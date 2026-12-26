import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO, URL_MAILPIT } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { codigoTotp } from "../src/lib/acesso/totp";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { apertar, entrarNoPainel, ipProprio } from "./entrar";
import { assentar, entrarComo, semAnimacao, semRolagemLateral, tabletQueGira, telaEstreita } from "./responsivo";

/** Trocar o aparelho das duas etapas pelo menu da conta (issue #109, US45, E98). */
const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"contaAparelho" | "contaToque" | "perfilVer", PessoaDeTeste>;
const ITEM = "Trocar o aparelho das duas etapas";
const AVISO_DA_TROCA = "O aparelho das duas etapas da sua conta foi trocado";

const cartao = (page: Page) => page.getByRole("button", { name: /^Sua conta: / });
const passo1 = (page: Page) => page.getByRole("dialog", { name: ITEM });
const passo2 = (page: Page) => page.getByRole("dialog", { name: "Leia o QR code no aparelho novo" });
const passo3 = (page: Page) => page.getByRole("dialog", { name: "Guarde seus códigos novos" });
const codigos = (page: Page) => passo3(page).getByRole("list", { name: "Códigos de recuperação" }).getByRole("listitem");
const chaveNaTela = async (page: Page) => (await passo2(page).getByTestId("chave-totp").innerText()).replace(/\s/g, "");
/** Um código que não é o de agora, nem o de antes ou o de depois. */
const codigoErrado = async (segredo: string) => String((Number(await codigoTotp(segredo)) + 123_457) % 1_000_000).padStart(6, "0");

async function abrirPeloMenu(page: Page, toque = false) {
  if (telaEstreita(page)) {
    await apertar(page.getByRole("button", { name: "Sua conta", exact: true }), toque);
    await apertar(page.getByRole("dialog", { name: "Sua conta" }).getByRole("button", { name: ITEM }), toque);
  } else {
    await apertar(cartao(page), toque);
    await apertar(page.getByRole("menuitem", { name: ITEM }), toque);
  }
  await expect(passo1(page)).toBeVisible();
}

async function provarQuemE(page: Page, pessoa: PessoaDeTeste, segredo = pessoa.segredoTotp, toque = false) {
  await passo1(page).getByLabel("Senha atual *").fill(pessoa.senha);
  await passo1(page).getByLabel("Número 1 de 6").fill(await codigoTotp(segredo));
  await apertar(passo1(page).getByRole("button", { name: "Continuar" }), toque);
  await expect(passo2(page)).toBeVisible();
}

test("pelo teclado: erros, desistir, sem internet e a troca; só o aparelho novo entra (US45)", async ({ page, browser }) => {
  test.slow();
  const p = pessoas.contaAparelho;
  await ipProprio(page);
  await entrarComo(page, p, "/painel");
  const outro = await browser.newContext();
  const outraPagina = await outro.newPage();
  await entrarComo(outraPagina, p, "/painel");

  // Abre pelo teclado, com o cursor na senha.
  await cartao(page).focus();
  await page.keyboard.press("Enter");
  // O Radix muda o foco um instante depois da tecla: sem esperar cada item, uma seta se perde.
  await expect(page.getByRole("menuitem", { name: "Editar perfil" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Alterar senha" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: ITEM })).toBeFocused();
  await page.keyboard.press("Enter");
  const senha = passo1(page).getByLabel("Senha atual *");
  await expect(senha).toBeFocused();
  await expect(senha).toHaveAttribute("autocomplete", "current-password");
  await expect(passo1(page).getByLabel("Número 1 de 6")).toHaveAttribute("autocomplete", "one-time-code");

  // Falta o código; depois, a senha errada: um erro só para os dois, e o que foi digitado fica.
  await senha.fill("senha-errada-1");
  await page.keyboard.press("Enter");
  await expect(passo1(page).getByRole("alert")).toContainText("Digite os 6 números");
  await expect(passo1(page).getByLabel("Número 1 de 6")).toHaveAccessibleDescription(/Digite os 6 números/);
  await expect(senha).not.toHaveAttribute("aria-invalid");
  await passo1(page).getByLabel("Número 1 de 6").fill(await codigoTotp(p.segredoTotp));
  await page.keyboard.press("Enter");
  await expect(passo1(page).getByRole("alert")).toContainText("Senha ou código incorretos");
  await expect(senha).toBeFocused();
  await expect(senha).toHaveValue("senha-errada-1");
  await expect(senha).toHaveAccessibleDescription(/Senha ou código incorretos/);
  await expect(passo1(page).getByLabel("Número 1 de 6")).toHaveAttribute("aria-invalid", "true");

  // O QR code aparece, e desistir com Esc devolve o foco ao cartão.
  await provarQuemE(page, p);
  await expect(passo2(page).getByRole("img", { name: "QR code para o aplicativo autenticador" })).toBeVisible();
  const chaveDesistida = await chaveNaTela(page);
  await page.keyboard.press("Escape");
  await expect(passo2(page)).toBeHidden();
  await expect(cartao(page)).toBeFocused();

  // De novo: abre em branco, com outro QR code.
  await abrirPeloMenu(page);
  await expect(senha).toHaveValue("");
  await provarQuemE(page, p);
  const chave = await chaveNaTela(page);
  expect(chave).not.toBe(chaveDesistida);

  // Código errado do aparelho novo, e sem internet: o QR code continua na tela.
  const numero1 = passo2(page).getByLabel("Número 1 de 6");
  await numero1.fill(await codigoErrado(chave));
  await page.keyboard.press("Enter");
  await expect(passo2(page).getByRole("alert")).toContainText("Código incorreto");
  await page.context().setOffline(true);
  await page.keyboard.press("Enter");
  await expect(passo2(page).getByRole("alert")).toContainText("Sem conexão com o servidor");
  await page.context().setOffline(false);
  expect(await chaveNaTela(page)).toBe(chave);

  await numero1.fill(await codigoTotp(chave));
  await page.keyboard.press("Enter");
  await expect(codigos(page)).toHaveCount(8);

  // Os códigos só aparecem uma vez: Esc e clique fora não fecham, e não há X.
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await expect(passo3(page).getByRole("button", { name: "Fechar" })).toBeHidden();
  await expect(codigos(page)).toHaveCount(8);
  const concluir = passo3(page).getByRole("button", { name: "Concluir" });
  await expect(concluir).toBeDisabled();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await passo3(page).getByRole("button", { name: "Copiar" }).click();
  await expect(page.getByText("Códigos copiados.")).toBeVisible();
  expect((await page.evaluate(() => navigator.clipboard.readText())).split(/\r?\n/)).toEqual(await codigos(page).allInnerTexts());
  await passo3(page).getByLabel("Guardei os códigos em um lugar seguro").check();
  await concluir.click();
  await expect(passo3(page)).toBeHidden();
  await expect(cartao(page)).toBeFocused();

  // Esta sessão continua; a outra acabou. O aparelho antigo não entra, e o novo entra.
  await page.goto("/painel/conteudos");
  await expect(cartao(page)).toBeVisible();
  await outraPagina.goto("/painel/conteudos");
  await expect(outraPagina.getByText("Sua sessão expirou")).toBeVisible();
  await outraPagina.goto("/painel/entrar");
  await outraPagina.getByLabel("E-mail de trabalho").fill(p.email);
  await outraPagina.getByLabel("Senha").fill(p.senha);
  await outraPagina.getByRole("button", { name: "Continuar" }).click();
  await outraPagina.getByLabel("Número 1 de 6").fill(await codigoTotp(p.segredoTotp));
  await outraPagina.getByRole("button", { name: "Confirmar e entrar" }).click();
  await expect(outraPagina.getByRole("alert").filter({ hasText: "Não foi possível entrar" })).toBeVisible();
  await outraPagina.goto("/painel/entrar");
  await entrarNoPainel(outraPagina, { ...p, segredoTotp: chave });
  await expect(cartao(outraPagina)).toBeVisible();
  await outro.close();

  await expect
    .poll(async () => {
      const busca = await fetch(`${URL_MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${p.email}"`)}`);
      return ((await busca.json()) as { messages: { Subject: string }[] }).messages.map((m) => m.Subject);
    })
    .toContain(AVISO_DA_TROCA);
});

test("com código de recuperação; se a troca foi cancelada em outra aba, volta ao começo e nada muda (US45)", async ({ page, context }) => {
  const p = pessoas.perfilVer;
  await ipProprio(page);
  await entrarComo(page, p, "/painel");
  await abrirPeloMenu(page);
  await passo1(page).getByLabel("Senha atual *").fill(p.senha);
  // O erro do código do aplicativo some ao escolher o de recuperação.
  await passo1(page).getByRole("button", { name: "Continuar" }).click();
  await expect(passo1(page).getByRole("alert")).toBeVisible();
  await passo1(page).getByRole("button", { name: "Sem o aparelho atual? Use um código de recuperação" }).click();
  await expect(passo1(page).getByRole("alert")).toBeHidden();
  // A senha digitada fica ao trocar o tipo de código. Minúsculas e sem hífen também valem.
  await expect(passo1(page).getByLabel("Senha atual *")).toHaveValue(p.senha);
  await passo1(page).getByLabel("Código de recuperação *").fill(p.codigosRecuperacao[0]!.toLowerCase().replace("-", ""));
  await passo1(page).getByRole("button", { name: "Continuar" }).click();
  const chave = await chaveNaTela(page);

  const outraAba = await context.newPage();
  await outraAba.goto("/painel");
  await abrirPeloMenu(outraAba);
  await provarQuemE(outraAba, p);
  await Promise.all([outraAba.waitForResponse((r) => r.request().method() === "POST"), passo2(outraAba).getByRole("button", { name: "Cancelar" }).click()]);
  await expect(passo2(outraAba)).toBeHidden();

  await passo2(page).getByLabel("Número 1 de 6").fill(await codigoTotp(chave));
  await passo2(page).getByRole("button", { name: "Trocar aparelho" }).click();
  await expect(passo1(page).getByRole("alert")).toContainText("o aparelho antigo continua valendo");
  // O aparelho antigo ainda prova quem é.
  await passo1(page).getByRole("button", { name: "Usar o código do aplicativo" }).click();
  await provarQuemE(page, p);
  await passo2(page).getByRole("button", { name: "Cancelar" }).click();
  await expect(passo2(page)).toBeHidden();
});

test("com toque: cada passo cabe na tela, e arrastar ou girar não perde os códigos @responsivo", async ({ page }, testInfo) => {
  test.slow();
  const toque = testInfo.project.use.hasTouch === true;
  const p = pessoas.contaToque;
  // A troca é de verdade: o segredo novo fica guardado para o próximo perfil que rodar no mesmo banco.
  const guardado = "e2e/.dados/aparelho-toque.json";
  const antes = existsSync(guardado) ? (JSON.parse(readFileSync(guardado, "utf8")) as { id: string; segredo: string }) : null;
  const segredo = antes?.id === p.id ? antes.segredo : p.segredoTotp;

  const cabeNaTela = async () => {
    await semAnimacao(page);
    await assentar(page);
    await semRolagemLateral(page);
    const tela = page.viewportSize()!;
    const caixa = (await page.getByRole("dialog").boundingBox())!;
    expect(caixa.x).toBeGreaterThanOrEqual(0);
    expect(caixa.y).toBeGreaterThanOrEqual(0);
    expect(caixa.x + caixa.width).toBeLessThanOrEqual(tela.width);
    expect(caixa.y + caixa.height).toBeLessThanOrEqual(tela.height + 1);
    if (toque) expect(await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: "[role=dialog]" })).toEqual([]);
  };

  await ipProprio(page);
  await entrarComo(page, { ...p, segredoTotp: segredo }, "/painel", { toque });
  await abrirPeloMenu(page, toque);
  await expect(passo1(page).getByRole("link", { name: "Peça uma nova senha por e-mail" })).toHaveAttribute("href", "/painel/entrar/esqueci");
  await cabeNaTela();
  await provarQuemE(page, p, segredo, toque);
  await cabeNaTela();
  // A chave quebra a linha só entre os grupos de 4, para copiar à mão.
  const partidos = await passo2(page)
    .getByTestId("chave-totp")
    .evaluate((el) => {
      const texto = el.firstChild!;
      return [...texto.textContent!.matchAll(/\S+/g)].filter((g) => {
        const faixa = document.createRange();
        faixa.setStart(texto, g.index);
        faixa.setEnd(texto, g.index + g[0].length);
        return faixa.getClientRects().length > 1;
      }).length;
    });
  expect(partidos).toBe(0);
  const chave = await chaveNaTela(page);
  await passo2(page).getByLabel("Número 1 de 6").fill(await codigoTotp(chave));
  await apertar(passo2(page).getByRole("button", { name: "Trocar aparelho" }), toque);
  await expect(codigos(page)).toHaveCount(8);
  writeFileSync(guardado, JSON.stringify({ id: p.id, segredo: chave }));
  await cabeNaTela();
  const mostrados = await codigos(page).allInnerTexts();

  if (telaEstreita(page)) {
    // Arrastar a folha para baixo, pela alça, e tocar fora não fecham.
    const topo = (await passo3(page).boundingBox())!;
    await page.mouse.move(topo.x + topo.width / 2, topo.y + 8);
    await page.mouse.down();
    await page.mouse.move(topo.x + topo.width / 2, topo.y + topo.height * 0.8, { steps: 12 });
    await page.mouse.up();
    await page.mouse.click(topo.x + topo.width / 2, 5);
    await cabeNaTela();
    expect(await codigos(page).allInnerTexts()).toEqual(mostrados);
  }
  const giro = tabletQueGira(testInfo.project.name);
  if (giro) {
    for (const tamanho of telaEstreita(page) ? [giro.deitado, giro.emPe] : [giro.emPe, giro.deitado]) {
      await page.setViewportSize(tamanho);
      await cabeNaTela();
      expect(await codigos(page).allInnerTexts()).toEqual(mostrados);
    }
  }

  await apertar(passo3(page).getByText("Guardei os códigos em um lugar seguro"), toque);
  await apertar(passo3(page).getByRole("button", { name: "Concluir" }), toque);
  await expect(passo3(page)).toBeHidden();
});
