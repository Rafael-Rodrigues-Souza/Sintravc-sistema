import { readFileSync } from "node:fs";

import { expect, test, type Locator, type Page } from "@playwright/test";

import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { limparAgenda, servicoDaAgenda } from "./agenda";
import { consultar } from "./banco";
import { semAvisoDeCookies } from "./dados-do-site";
import { publicarDocumentoPelaTela } from "./documentos";
import { contarAcoes, segurarPaginaNova } from "./espera";
import { publicarNoticiaPelaTela } from "./noticias";
import { adicionarEpisodioPelaTela, limparRadio } from "./radio";
import { entrarComo } from "./responsivo";

// Seletores que trocam a lista, pelo teclado (E97): no seletor fechado, a seta, as letras, Home, End, Page Up
// e Page Down já trocam a opção. A lista carrega uma vez, meio segundo depois da última tecla; Tab e Enter
// aplicam na hora; o foco fica no seletor e o Voltar traz o filtro de antes.

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "com" | "atd", PessoaDeTeste>;

const combo = (page: Page, nome: string) => page.getByRole("combobox", { name: nome });

/** Abre o endereço com o relógio da página parado: o meio segundo só passa com `runFor`. Espera a hidratação do seletor. */
async function abrirComRelogioParado(page: Page, endereco: string, seletor: Locator) {
  await page.clock.install();
  await page.goto(endereco);
  await hidratado(seletor);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000);
}

/** Antes de o React assumir a página, a tecla troca a opção e ninguém fica sabendo. */
async function hidratado(seletor: Locator) {
  await expect.poll(() => seletor.evaluate((e) => Object.keys(e).some((k) => k.startsWith("__reactProps")))).toBe(true);
}

/** Os pedidos da página nova (sem os que o Next adianta para os links à vista). */
function contarConsultas(page: Page) {
  const consultas: string[] = [];
  page.on("request", (r) => {
    const c = r.headers();
    if (c["rsc"] === "1" && !c["next-router-prefetch"] && !c["next-router-segment-prefetch"]) consultas.push(r.url());
  });
  return consultas;
}

const historico = (page: Page) => page.evaluate(() => window.history.length);

test.describe("no painel", () => {
  test("três setas: uma consulta, uma entrada no Voltar, a opção na hora e o foco no seletor", async ({ page }) => {
    await entrarComo(page, pessoas.com, "/painel");
    const mostrar = combo(page, "Mostrar");
    await abrirComRelogioParado(page, "/painel/conteudos", mostrar);
    const consultas = contarConsultas(page);
    const antes = await historico(page);

    await mostrar.focus();
    for (const valor of ["noticia", "edital", "acordo"]) {
      await page.keyboard.press("ArrowDown");
      await expect(mostrar).toHaveValue(valor);
    }
    await page.clock.runFor(400);
    expect(consultas).toEqual([]);
    await page.clock.runFor(100);
    await page.clock.resume();
    await expect(page).toHaveURL(/\/painel\/conteudos\?tipo=acordo$/);
    expect(consultas).toHaveLength(1);
    await expect(mostrar).toBeFocused();

    // Outra seta, com a lista já trocada e o foco ainda no seletor: troca de novo, na mesma entrada do histórico.
    await page.keyboard.press("ArrowUp");
    await expect(page).toHaveURL(/tipo=edital$/);
    await expect(mostrar).toBeFocused();
    expect(await historico(page)).toBe(antes + 1);

    await page.goBack();
    await expect(page).toHaveURL(/\/painel\/conteudos$/);
    await expect(mostrar).toHaveValue("");
  });

  test("letra, End e Home seguem a mesma regra; Enter e Tab aplicam na hora", async ({ page }) => {
    await entrarComo(page, pessoas.adm, "/painel");
    const mes = combo(page, "Mês");
    await abrirComRelogioParado(page, "/painel/agenda/relatorios?periodo=mes&ref=2025-06", mes);
    const consultas = contarConsultas(page);
    await mes.focus();
    await page.keyboard.press("m");
    await expect(mes).toHaveValue("3");
    await page.keyboard.press("End");
    await expect(mes).toHaveValue("12");
    await page.keyboard.press("Home");
    await expect(mes).toHaveValue("1");
    await page.clock.runFor(400);
    expect(consultas).toEqual([]);

    // O relógio está parado: sem o Enter, nada mudaria.
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/ref=2025-01/);
    expect(consultas).toHaveLength(1);
    await expect(mes).toBeFocused();

    await page.keyboard.press("ArrowDown");
    await expect(mes).toHaveValue("2");
    await page.keyboard.press("Tab");
    await expect(page).toHaveURL(/ref=2025-02/);
    await expect(combo(page, "Ano")).toBeFocused();
    expect(consultas).toHaveLength(2);
  });

  test("com a lista de opções aberta pelo teclado, a escolha com Enter vale na hora", async ({ page }) => {
    await entrarComo(page, pessoas.com, "/painel");
    const mostrar = combo(page, "Mostrar");
    await abrirComRelogioParado(page, "/painel/conteudos", mostrar);
    await mostrar.focus();
    for (const [abrir, tipo] of [["Alt+ArrowDown", "noticia"], ["Space", "edital"]] as const) {
      await page.keyboard.press(abrir);
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(new RegExp(`tipo=${tipo}$`));
      await expect(mostrar).toBeFocused();
    }
  });

  test("dois seletores antes de a página responder: as duas escolhas valem", async ({ page }) => {
    await entrarComo(page, pessoas.com, "/painel/conteudos");
    const [estado, categoria] = [combo(page, "Estado"), combo(page, "Categoria")];
    await hidratado(estado);
    const soltar = await segurarPaginaNova(page);
    await estado.focus();
    await page.keyboard.press("ArrowDown");
    const escolhido = await estado.inputValue();
    expect(escolhido).not.toBe("");
    await page.keyboard.press("Tab");
    await expect(categoria).toBeFocused();
    await page.keyboard.press("ArrowDown");
    const daCategoria = await categoria.inputValue();
    expect(daCategoria).not.toBe("");
    await page.keyboard.press("Tab");
    await expect(estado).toHaveValue(escolhido);
    await expect(categoria).toHaveValue(daCategoria);
    await soltar();
    await expect(page).toHaveURL(new RegExp(`estado=${escolhido}&categoria=${daCategoria}$`));
  });

  test("no celular, a escolha na folha de filtros vale mesmo com a folha fechada e o “Mostrar” trocado antes da resposta", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await entrarComo(page, pessoas.com, "/painel/conteudos");
    const mostrar = combo(page, "Mostrar");
    await hidratado(mostrar);
    const soltar = await segurarPaginaNova(page);
    await page.getByRole("button", { name: "Filtros" }).click();
    const folha = page.getByRole("dialog", { name: "Filtros" });
    await folha.getByRole("combobox", { name: "Estado" }).selectOption("rascunho");
    await folha.getByRole("button", { name: "Ver resultados" }).click();
    await expect(folha).toHaveCount(0);
    await mostrar.selectOption("noticia");
    await soltar();
    await expect(page).toHaveURL(/estado=rascunho&tipo=noticia$/);
  });

  test("Relatórios: mês e ano escolhidos com o mouse antes de a página responder valem juntos", async ({ page }) => {
    await entrarComo(page, pessoas.adm, "/painel/agenda/relatorios?periodo=mes&ref=2025-06");
    const [mes, ano] = [combo(page, "Mês"), combo(page, "Ano")];
    await hidratado(mes);
    const soltar = await segurarPaginaNova(page);
    await mes.selectOption("3");
    await ano.selectOption("2024");
    await expect(mes).toHaveValue("3");
    await expect(ano).toHaveValue("2024");
    await soltar();
    await expect(page).toHaveURL(/ref=2024-03/);
    await expect(mes).toHaveValue("3");
  });

  test("o Voltar cancela a troca pendente e mostra o que está no endereço", async ({ page }) => {
    await entrarComo(page, pessoas.com, "/painel");
    const mostrar = combo(page, "Mostrar");
    await abrirComRelogioParado(page, "/painel/conteudos", mostrar);
    await mostrar.selectOption("noticia");
    await expect(page).toHaveURL(/tipo=noticia$/);
    await mostrar.focus();
    await page.keyboard.press("ArrowDown");
    await expect(mostrar).toHaveValue("edital");
    await page.goBack();
    await expect(page).toHaveURL(/\/painel\/conteudos$/);
    await expect(mostrar).toHaveValue("");
    const consultas = contarConsultas(page);
    await page.clock.runFor(1_000);
    expect(consultas).toEqual([]);

  });

  test("“Limpar filtros” cancela a troca pendente e mostra o que está no endereço", async ({ page }) => {
    await entrarComo(page, pessoas.com, "/painel");
    const mostrar = combo(page, "Mostrar");
    await abrirComRelogioParado(page, "/painel/conteudos?busca=nada-com-este-nome-e2e", mostrar);
    await mostrar.focus();
    await page.keyboard.press("ArrowDown");
    await expect(mostrar).toHaveValue("noticia");
    await page.getByRole("link", { name: "Limpar filtros" }).click();
    await expect(page).toHaveURL(/\/painel\/conteudos$/);
    await expect(mostrar).toHaveValue("");
    await page.clock.runFor(1_000);
    await expect(page).toHaveURL(/\/painel\/conteudos$/);
    await expect(mostrar).toHaveValue("");
  });

  test("Atividade: a seta na Área e a Pessoa logo depois valem juntas, com o foco no lugar", async ({ page }) => {
    await entrarComo(page, pessoas.adm, "/painel/atividade");
    const [area, pessoa] = [combo(page, "Área"), combo(page, "Pessoa")];
    await hidratado(area);
    const soltar = await segurarPaginaNova(page);
    await area.focus();
    await page.keyboard.press("ArrowDown");
    const daArea = await area.inputValue();
    expect(daArea).not.toBe("");
    // A Ação está desligada até a área chegar: o Tab vai direto para a Pessoa.
    await page.keyboard.press("Tab");
    await expect(pessoa).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(pessoa).toHaveValue("sistema");
    await page.keyboard.press("Enter");
    await soltar();
    await expect(page).toHaveURL(new RegExp(`area=${daArea}&pessoa=sistema$`));
    await expect(pessoa).toBeFocused();
  });

  test.describe("Agenda", () => {
    test.beforeEach(() => limparAgenda());
    test.afterEach(async () => {
      await limparAgenda();
      await consultar((sql) => sql`update pessoa_equipe set filtro_agenda = null where id = ${pessoas.atd.id} returning id`);
    });

    test("o filtro de serviço grava uma vez para várias setas, e o foco fica no campo", async ({ page }) => {
      await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
      await servicoDaAgenda("Assessoria jurídica");
      await consultar((sql) => sql`update pessoa_equipe set filtro_agenda = null where id = ${pessoas.atd.id} returning id`);
      await entrarComo(page, pessoas.atd, "/painel");
      const mostrar = combo(page, "Mostrar");
      await abrirComRelogioParado(page, "/painel/agenda", mostrar);
      await expect(mostrar).toHaveValue("meus");
      const acoes = contarAcoes(page);
      await mostrar.focus();
      await page.keyboard.press("ArrowDown");
      await expect(mostrar).toHaveValue("todos");
      await page.keyboard.press("End");
      const ultimo = await mostrar.inputValue();
      expect(ultimo).not.toBe("todos");
      await expect(mostrar).toBeFocused();
      expect(acoes).toEqual([]);
      const gravou = page.waitForResponse((r) => !!r.request().headers()["next-action"]);
      await page.clock.runFor(500);
      await page.clock.resume();
      await gravou;
      await expect(mostrar).toBeEnabled();
      await expect(mostrar).toBeFocused();
      expect(acoes).toHaveLength(1);
      await page.reload();
      await expect(mostrar).toHaveValue(ultimo);
    });
  });
});

test.describe("no site", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await semAvisoDeCookies(page, baseURL);
  });

  test("Notícias: as setas na categoria fazem uma consulta, o foco fica, e a ordem logo depois vale junto", async ({ page }) => {
    await entrarComo(page, pessoas.com, "/painel");
    for (const categoria of ["Jurídico", "Geral"]) await publicarNoticiaPelaTela(page, `Setas em ${categoria} ${Date.now()}`, { categoria });

    const categoria = page.getByLabel("Categoria", { exact: true });
    const ordem = page.getByLabel("Ordenar");
    await abrirComRelogioParado(page, "/noticias", categoria);
    const consultas = contarConsultas(page);
    const antes = await historico(page);
    await categoria.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    const segunda = await categoria.inputValue();
    expect(segunda).not.toBe("");
    expect(consultas).toEqual([]);
    await page.clock.runFor(500);
    await page.clock.resume();
    await expect(page).toHaveURL(new RegExp(`/noticias\\?categoria=${segunda}$`));
    expect(consultas).toHaveLength(1);
    await expect(categoria).toBeFocused();
    expect(await historico(page)).toBe(antes + 1);
    await page.goBack();
    await expect(page).toHaveURL(/\/noticias$/);
    await expect(categoria).toHaveValue("");

    const soltar = await segurarPaginaNova(page);
    await categoria.selectOption(segunda);
    await ordem.selectOption("antigas");
    await expect(categoria).toHaveValue(segunda);
    await expect(ordem).toHaveValue("antigas");
    await soltar();
    await expect(page).toHaveURL(new RegExp(`categoria=${segunda}&ordem=antigas$`));
    await expect(categoria).toHaveValue(segunda);
    await expect(ordem).toHaveValue("antigas");
  });

  test("Documentos: tipo e ano seguidos valem juntos, com o texto digitado; o Voltar mostra o endereço", async ({ page }) => {
    await entrarComo(page, pessoas.adm, "/painel");
    const id = await publicarDocumentoPelaTela(page, {
      tipo: "edital",
      titulo: `Edital das setas ${Date.now()}`,
      numero: "143/2026",
      subtipo: "Convocação",
      categoria: "Assembleias",
      resumo: "Edital de teste dos seletores.",
      pdf: { nome: "edital-setas.pdf", linhas: ["Edital de teste"] },
    });
    try {
      await page.goto("/documentos/editais");
      const [tipo, ano] = [combo(page, "Tipo"), combo(page, "Ano")];
      const busca = page.getByRole("searchbox");
      await hidratado(tipo);
      await busca.fill("setas");
      const soltar = await segurarPaginaNova(page);
      await tipo.focus();
      await page.keyboard.press("ArrowDown");
      const doTipo = await tipo.inputValue();
      expect(doTipo).not.toBe("");
      await page.keyboard.press("Tab");
      await expect(ano).toBeFocused();
      await page.keyboard.press("ArrowDown");
      const doAno = await ano.inputValue();
      expect(doAno).not.toBe("");
      await page.keyboard.press("Enter");
      await soltar();
      await expect(page).toHaveURL(new RegExp(`/documentos/editais\\?busca=setas&tipo=${doTipo}&ano=${doAno}$`));
      await expect(ano).toBeFocused();
      await expect(busca).toHaveValue("setas");

      await page.goBack();
      await expect(page).toHaveURL(/\/documentos\/editais$/);
      await expect(tipo).toHaveValue("");
      await expect(ano).toHaveValue("");
      await expect(busca).toHaveValue("");
    } finally {
      await consultar((sql) => sql`update conteudo set estado = 'arquivado' where id = ${id} returning id`);
    }
  });

  test("Rádio: a seta no tema leva o texto digitado e o foco fica no seletor", async ({ page }) => {
    const tema = `Setas ${Date.now()}`;
    await limparRadio();
    await consultar((sql) => sql`insert into categoria (nome, cor, ordem, escopos) values (${tema}, 'azul', 91, '{radio}') returning id`);
    try {
      await entrarComo(page, pessoas.com, "/painel/radio");
      await adicionarEpisodioPelaTela(page, { titulo: "Pausas e saúde", numero: "21", tema });
      await page.goto("/radio-chofer");
      const seletor = combo(page, "Tema");
      await hidratado(seletor);
      await page.getByRole("searchbox").fill("pausas");
      await seletor.focus();
      await page.keyboard.press("ArrowDown");
      await expect(page).toHaveURL(/\/radio-chofer\?busca=pausas&tema=setas-\d+$/);
      await expect(seletor).toBeFocused();
    } finally {
      await limparRadio();
      await consultar((sql) => sql`delete from categoria where nome = ${tema} returning id`);
    }
  });
});
