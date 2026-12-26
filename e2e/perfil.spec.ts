import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { RESPONSIVO } from "../playwright.config";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { consultar } from "./banco";
import { apertar } from "./entrar";
import { entrarComo, semAnimacao, telaEstreita } from "./responsivo";

/**
 * Menu da conta (US44, E78): Editar perfil (foto e nome), Tema e Sair. Uma pessoa por fluxo
 * (scripts/e2e-pessoas.ts): a Olga muda nome e foto; o Otávio só abre o menu nos perfis do CI.
 */
const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"perfil" | "perfilVer", PessoaDeTeste>;

const cartao = (page: Page) => page.getByRole("button", { name: /^Sua conta: / });
const menu = (page: Page) => page.getByRole("menu");
const editar = (page: Page) => page.getByRole("dialog", { name: "Editar perfil" });

/** Foto "de celular em pé": gravada deitada, com EXIF Orientation 6 (metade vermelha vira o topo). */
async function fotoDeCelularEmPe(): Promise<Buffer> {
  const vermelho = await sharp({ create: { width: 600, height: 600, channels: 3, background: "#d22" } }).png().toBuffer();
  return sharp({ create: { width: 1200, height: 600, channels: 3, background: "#036" } })
    .composite([{ input: vermelho, left: 0, top: 0 }])
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
}

test.describe("Menu da conta no computador", () => {
  test.afterAll(async () => {
    // Volta a Olga ao começo, para a próxima rodada (a Atividade fica: só aceita inserção).
    await consultar((sql) => sql`update pessoa_equipe set nome = ${pessoas.perfil.nome}, imagem = null where email = ${pessoas.perfil.email} returning id`);
  });

  test("teclado e leitor de tela: o cartão abre o menu, as setas percorrem e o Esc devolve o foco (CA-US44.1)", async ({ page }) => {
    await entrarComo(page, pessoas.perfil, "/painel");

    await cartao(page).focus();
    await page.keyboard.press("Enter");
    await expect(menu(page)).toBeVisible();
    // Com o menu aberto, o resto da página fica fora do leitor de tela (aria-hidden), o cartão também.
    await expect(page.getByRole("button", { name: /^Sua conta: /, includeHidden: true })).toHaveAttribute("aria-expanded", "true");
    await expect(menu(page).getByRole("menuitem", { name: "Editar perfil" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu(page).getByRole("menuitem", { name: "Alterar senha" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu(page).getByRole("menuitem", { name: "Trocar o aparelho das duas etapas" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu(page).getByRole("menuitemradio", { name: "Tema claro" })).toBeFocused();
    await expect(menu(page).getByRole("menuitemradio", { name: "Tema claro" })).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("ArrowDown");
    await expect(menu(page).getByRole("menuitemradio", { name: "Tema escuro" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu(page)).toBeHidden();
    await expect(cartao(page)).toBeFocused();
  });

  test("tema: segue o aparelho até o clique no sol ou na lua; depois vale a escolha, mesmo ao recarregar (CA-US44.4)", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await entrarComo(page, pessoas.perfil, "/painel");
    const html = page.locator("html");

    // Sem escolha: o painel acompanha o aparelho.
    await expect(html).not.toHaveClass(/\bdark\b/);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(html).toHaveClass(/\bdark\b/);

    // Escolhe o sol com o aparelho escuro: o menu fica aberto e o painel clareia.
    await cartao(page).click();
    await expect(menu(page).getByRole("menuitemradio", { name: "Tema escuro" })).toHaveAttribute("aria-checked", "true");
    await menu(page).getByRole("menuitemradio", { name: "Tema claro" }).click();
    await expect(html).not.toHaveClass(/\bdark\b/);
    await expect(menu(page).getByRole("menuitemradio", { name: "Tema claro" })).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");

    // A escolha vale sobre o aparelho, também depois de recarregar.
    await page.reload();
    await expect(html).not.toHaveClass(/\bdark\b/);
    await cartao(page).click();
    await menu(page).getByRole("menuitemradio", { name: "Tema escuro" }).click();
    await expect(html).toHaveClass(/\bdark\b/);
    await page.emulateMedia({ colorScheme: "light" });
    await page.reload();
    await expect(html).toHaveClass(/\bdark\b/);
  });

  test("Editar perfil: troca o nome, envia uma foto de celular em pé e remove a foto (CA-US44.2, CA-US44.3)", async ({ page }) => {
    await entrarComo(page, pessoas.perfil, "/painel");

    // Nome vazio: o campo avisa e nada muda.
    await cartao(page).click();
    await menu(page).getByRole("menuitem", { name: "Editar perfil" }).click();
    await expect(editar(page)).toBeVisible();
    const nome = editar(page).getByLabel("Nome");
    await expect(nome).toHaveValue(pessoas.perfil.nome);
    await nome.fill("   ");
    await editar(page).getByRole("button", { name: "Salvar nome" }).click();
    await expect(editar(page).getByText("Informe o seu nome.")).toBeVisible();
    await expect(nome).toBeFocused();

    // Nome novo: aparece no cartão e na saudação da Visão geral.
    await nome.fill("Olívia Perfil Santos");
    await editar(page).getByRole("button", { name: "Salvar nome" }).click();
    await expect(page.getByText("Nome salvo")).toBeVisible();
    await expect(editar(page)).toBeHidden();
    await expect(cartao(page)).toHaveAccessibleName("Sua conta: Olívia Perfil Santos");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Olívia");

    // Foto: escolhida pelo seletor de arquivos, como no aparelho.
    await cartao(page).click();
    await menu(page).getByRole("menuitem", { name: "Editar perfil" }).click();
    const seletor = page.waitForEvent("filechooser");
    await editar(page).getByRole("button", { name: "Enviar foto" }).click();
    await (await seletor).setFiles({ name: "IMG_0001.jpg", mimeType: "image/jpeg", buffer: await fotoDeCelularEmPe() });
    await expect(page.getByText("Foto atualizada")).toBeVisible();
    await expect(editar(page).getByRole("button", { name: "Trocar foto" })).toBeVisible();

    const foto = editar(page).locator("img");
    await expect(foto).toHaveAttribute("src", /^\/api\/equipe\/foto\/[0-9a-f-]{36}-[0-9a-f]{16}\.webp$/);
    await expect.poll(() => foto.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([256, 256]);
    // Em pé: o topo da foto é vermelho (a orientação do celular foi aplicada antes do corte).
    const topo = await foto.evaluate((img: HTMLImageElement) => {
      const tela = document.createElement("canvas");
      tela.width = img.naturalWidth;
      tela.height = img.naturalHeight;
      const ctx = tela.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      return Array.from(ctx.getImageData(128, 16, 1, 1).data);
    });
    expect(topo[0], "vermelho em cima").toBeGreaterThan(180);

    // Ao fechar, a foto está no cartão do menu lateral.
    const endereco = await foto.getAttribute("src");
    await page.keyboard.press("Escape");
    await expect(editar(page)).toBeHidden();
    await expect(cartao(page).locator("img")).toHaveAttribute("src", endereco!);

    // Remover, com confirmação: voltam as iniciais.
    await cartao(page).click();
    await menu(page).getByRole("menuitem", { name: "Editar perfil" }).click();
    await editar(page).getByRole("button", { name: "Remover foto" }).click();
    const confirmar = page.getByRole("alertdialog", { name: "Remover a sua foto?" });
    await expect(confirmar).toBeVisible();
    await confirmar.getByRole("button", { name: "Remover foto" }).click();
    await expect(page.getByText("Foto removida")).toBeVisible();
    await expect(editar(page).getByRole("button", { name: "Enviar foto" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(editar(page)).toBeHidden();
    await expect(cartao(page).locator("[data-avatar=iniciais]")).toHaveText("OS");

    const atividades = await consultar(
      (sql) => sql<{ acao: string }[]>`
        select a.acao from atividade a join pessoa_equipe p on p.id::text = a.alvo_id
        where p.email = ${pessoas.perfil.email} and a.acao like 'perfil.%' order by a.id desc limit 3`,
    );
    expect(atividades.map((a) => a.acao).reverse()).toEqual(["perfil.editar_nome", "perfil.trocar_foto", "perfil.remover_foto"]);
  });
});

test.describe("Menu da conta no celular e no tablet @responsivo", () => {
  test("o avatar abre a conta com toque, o tema muda e o Editar perfil cabe na tela", async ({ page }, testInfo) => {
    const toque = testInfo.project.use.hasTouch === true;
    await entrarComo(page, pessoas.perfilVer, "/painel", { toque });
    const janela = page.viewportSize()!;

    if (telaEstreita(page)) {
      // Celular e tablet em pé: o avatar do topo abre a folha “Sua conta” (E78).
      await apertar(page.getByRole("button", { name: "Sua conta", exact: true }), toque);
      const folha = page.getByRole("dialog", { name: "Sua conta" });
      await expect(folha).toBeVisible();
      await semAnimacao(page);
      await expect(folha.getByText(pessoas.perfilVer.nome, { exact: true })).toBeVisible();
      if (toque) expect(await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: "[role=dialog]" })).toEqual([]);
      await apertar(folha.getByRole("button", { name: "Tema escuro" }), toque);
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      await expect(folha.getByRole("button", { name: "Tema escuro" })).toHaveAttribute("aria-pressed", "true");
      await apertar(folha.getByRole("button", { name: "Editar perfil" }), toque);
    } else {
      // Do iPad deitado em diante: o cartão do pé do menu lateral abre o menu pequeno.
      await apertar(cartao(page), toque);
      await expect(menu(page)).toBeVisible();
      await semAnimacao(page);
      if (toque) expect(await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: "[role=menu]" })).toEqual([]);
      const caixaDoMenu = (await menu(page).boundingBox())!;
      expect(caixaDoMenu.y, "o menu cabe na tela, acima do cartão").toBeGreaterThanOrEqual(0);
      await apertar(menu(page).getByRole("menuitemradio", { name: "Tema escuro" }), toque);
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      // O menu continua aberto depois de escolher o tema.
      await apertar(menu(page).getByRole("menuitem", { name: "Editar perfil" }), toque);
    }

    await expect(editar(page)).toBeVisible();
    await semAnimacao(page);
    const caixa = (await editar(page).boundingBox())!;
    expect(caixa.x).toBeGreaterThanOrEqual(0);
    expect(caixa.x + caixa.width).toBeLessThanOrEqual(janela.width);
    if (toque) expect(await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: "[role=dialog]" })).toEqual([]);
    // A janela fecha pelo X; a folha, pelo “Fechar” do rodapé (os dois se chamam “Fechar”).
    await apertar(editar(page).getByRole("button", { name: "Fechar" }), toque);
    await expect(editar(page)).toBeHidden();
  });
});
