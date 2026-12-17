import { readFileSync } from "node:fs";

import { expect, test, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";

import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { agendamentoNoBanco, amanha, limparAgenda, naBahia, pessoaNoBanco, servicoDaAgenda } from "./agenda";
import { consultar } from "./banco";
import { apertar } from "./entrar";
import { barraDoCorpo, entrarComo, semAnimacao } from "./responsivo";

/**
 * Cartões, linhas e botões quadrados do painel com o mouse e o toque (E83, #127): o que se clica muda
 * só a cor e a borda, em 150 ms, sem subir e sem sombra; o que não se clica não muda; o botão de 36 px
 * encolhe ao apertar, menos o que abre menu.
 */

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm", PessoaDeTeste>;
const MARCA = "cartões do painel e2e";
const ARQUIVO = "cartoes-painel-e2e.png";

type Visual = { fundo: string; borda: string; sobe: string; sombra: string; escala: string; largura: number; altura: number; tempo: string };
const visual = (alvo: Locator) =>
  alvo.evaluate((e): Visual => {
    const s = getComputedStyle(e);
    const caixa = e.getBoundingClientRect();
    return { fundo: s.backgroundColor, borda: s.borderTopColor, sobe: s.translate, sombra: s.boxShadow, escala: s.scale, largura: caixa.width, altura: caixa.height, tempo: s.transitionDuration };
  });

/** Põe o mouse em cima e espera a transição terminar. Devolve como estava antes e como ficou. */
async function antesEDepoisDoMouse(page: Page, alvo: Locator) {
  await alvo.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await semAnimacao(page);
  const antes = await visual(alvo);
  await alvo.hover();
  await semAnimacao(page);
  return { antes, depois: await visual(alvo) };
}

/** Muda só a cor e a borda, em 150 ms: não sobe, não ganha sombra e não muda de tamanho. */
function soCorEBorda({ antes, depois }: { antes: Visual; depois: Visual }, muda: { fundo?: boolean; borda?: boolean }) {
  if (muda.fundo || muda.borda) expect(antes.tempo.split(", ")).toContain("0.15s");
  if (muda.fundo !== undefined) expect(depois.fundo !== antes.fundo).toBe(muda.fundo);
  if (muda.borda !== undefined) expect(depois.borda !== antes.borda).toBe(muda.borda);
  expect(depois.sobe).toBe("none");
  expect(depois.sombra).toBe(antes.sombra);
  expect(depois.largura).toBe(antes.largura);
  expect(depois.altura).toBe(antes.altura);
}

async function limpar() {
  await consultar((sql) => sql`delete from conteudo where titulo like ${`%${MARCA}`} returning id`);
  await consultar((sql) => sql`delete from midia where nome_arquivo = ${ARQUIVO} returning id`);
  await limparAgenda();
}

async function prepararAgenda() {
  await limparAgenda();
  const servico = await servicoDaAgenda("Corte cartões");
  const pessoa = await pessoaNoBanco("Rita Cartões");
  await agendamentoNoBanco(servico.id, pessoa.id, naBahia(amanha(), "09:00"));
  return pessoa;
}

/** Abre os atendimentos da pessoa atendida pelo endereço da ficha dela. */
async function abrirAtendimentos(page: Page, nome: string) {
  const [linha] = await consultar((sql) => sql<{ id: string }[]>`select id from pessoa_atendida where nome = ${nome}`);
  await page.goto(`/painel/agenda/pessoas/${linha!.id}?aba=atendimentos`);
  return page.getByRole("list", { name: /^Atendimentos de/ }).getByRole("link").first();
}

/** A escala do botão enquanto o mouse está apertado em cima dele. */
async function escalaApertado(page: Page, botao: Locator) {
  await botao.hover();
  await page.mouse.down();
  await semAnimacao(page);
  const escala = await botao.evaluate((e) => getComputedStyle(e).scale);
  await page.mouse.up();
  return escala;
}

async function prepararCalendario() {
  const dia = amanha();
  await consultar((sql) => sql`
    insert into conteudo (tipo, titulo, estado, agendado_para, agendado_por, autor_id, atualizado_por)
    values ('noticia', ${`Mutirão de saúde ${MARCA}`}, 'agendado', ${naBahia(dia, "10:00")}, ${pessoas.adm.id}, ${pessoas.adm.id}, ${pessoas.adm.id}),
           ('noticia', ${`Rascunho da assembleia ${MARCA}`}, 'rascunho', null, null, ${pessoas.adm.id}, ${pessoas.adm.id})
    returning id`);
  return dia;
}

test.describe.configure({ mode: "serial" });
test.beforeAll(limpar);
test.afterAll(limpar);

test("com o mouse, cartões e linhas do painel mudam só a cor e a borda, em 150 ms; o que não se clica não muda", async ({ page }) => {
  const pessoa = await prepararAgenda();
  const dia = await prepararCalendario();
  await entrarComo(page, pessoas.adm, "/painel");

  // Visão geral: o bloco é cartão com borda.
  soCorEBorda(await antesEDepoisDoMouse(page, page.getByRole("list", { name: "Conteúdos por estado" }).getByRole("link").first()), { fundo: true, borda: true });

  // Agenda: o agendamento é cartão.
  await page.goto(`/painel/agenda?dia=${dia}`);
  const agendamento = page.getByTestId("agendamento").getByRole("button", { name: new RegExp(pessoa.nome) });
  soCorEBorda(await antesEDepoisDoMouse(page, agendamento), { fundo: true, borda: true });

  // Pessoa atendida: o atendimento é cartão.
  soCorEBorda(await antesEDepoisDoMouse(page, await abrirAtendimentos(page, pessoa.nome)), { fundo: true, borda: true });

  // Calendário: o item colorido ganha a borda da cor do texto sem mudar de tamanho; o rascunho é cartão;
  // o quadro do dia não se clica.
  await page.goto(`/painel/conteudos?visao=calendario&mes=${dia.slice(0, 7)}`);
  const quadro = page.locator(`li[data-dia="${dia}"]`);
  const item = quadro.getByRole("link", { name: new RegExp(`Mutirão de saúde ${MARCA}`) });
  soCorEBorda(await antesEDepoisDoMouse(page, item), { fundo: false, borda: true });
  expect((await visual(item)).borda).toBe(await item.evaluate((e) => getComputedStyle(e).color));
  soCorEBorda(await antesEDepoisDoMouse(page, page.getByRole("link", { name: new RegExp(`Rascunho da assembleia ${MARCA}`) })), { fundo: true, borda: true });
  await page.mouse.move(0, 0);
  const vazio = page.locator("li[data-dia]").filter({ hasNot: page.getByRole("link") }).first();
  const semMouse = await visual(vazio);
  await vazio.hover();
  await semAnimacao(page);
  soCorEBorda({ antes: semMouse, depois: await visual(vazio) }, { fundo: false, borda: false });

  // Arrastar no calendário continua igual: o item agendado e o rascunho continuam arrastáveis.
  await expect(item).toHaveAttribute("draggable", "true");
  await expect(page.getByRole("link", { name: new RegExp(`Rascunho da assembleia ${MARCA}`) })).toHaveAttribute("draggable", "true");
});

test("Mídia: o arquivo comum escurece a borda; o selecionado só muda o fundo, sem mudar de tamanho nem perder a borda azul", async ({ page }) => {
  await entrarComo(page, pessoas.adm, "/painel/midia");
  const png = await sharp({ create: { width: 320, height: 180, channels: 3, background: "#02488d" } }).png().toBuffer();
  await page.getByTestId("entrada-arquivos").setInputFiles({ name: ARQUIVO, mimeType: "image/png", buffer: png });
  const cartao = page.getByRole("list", { name: "Arquivos" }).getByRole("link").filter({ hasText: ARQUIVO });
  await expect(cartao).toBeVisible();

  soCorEBorda(await antesEDepoisDoMouse(page, cartao), { fundo: true, borda: true });

  await cartao.click();
  await expect(cartao).toHaveAttribute("aria-current", "true");
  const selecionado = await antesEDepoisDoMouse(page, cartao);
  soCorEBorda(selecionado, { fundo: true, borda: false });
  expect(selecionado.depois.borda).toBe(selecionado.antes.borda);
  expect(await cartao.evaluate((e) => getComputedStyle(e).borderTopWidth)).toBe("2px");
});

test("botão quadrado de 36 px encolhe ao apertar; o que abre menu não", async ({ page }) => {
  await consultar((sql) => sql`
    insert into conteudo (tipo, titulo, estado, autor_id, atualizado_por)
    values ('noticia', ${`Pauta do menu ${MARCA}`}, 'rascunho', ${pessoas.adm.id}, ${pessoas.adm.id})
    returning id`);
  await entrarComo(page, pessoas.adm, "/painel/conteudos/noticia/nova");
  await page.getByRole("textbox", { name: /Corpo/ }).click();
  const negrito = barraDoCorpo(page).getByRole("button", { name: "Negrito (Ctrl+B)", exact: true });
  expect(await escalaApertado(page, negrito)).not.toBe("none");

  // O “⋯” da tabela de Conteúdos usa a mesma classe dos outros botões quadrados, mas abre menu.
  await page.goto("/painel/conteudos");
  const menu = page.getByRole("button", { name: `Mais ações para “Pauta do menu ${MARCA}”` });
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute("aria-haspopup", "menu");
  expect(await escalaApertado(page, menu)).toBe("none");
});

test("no toque, os cartões do painel não sobem, não ganham sombra e não mudam de tamanho @responsivo", async ({ page, hasTouch }) => {
  const pessoa = await prepararAgenda();
  await entrarComo(page, pessoas.adm, "/painel", { toque: hasTouch });
  const bloco = page.getByRole("list", { name: "Conteúdos por estado" }).getByRole("link").first();
  const antes = await visual(bloco);
  await bloco.evaluate((e) => e.addEventListener("click", (ev) => ev.preventDefault(), { once: true }));
  await apertar(bloco, hasTouch);
  await semAnimacao(page);
  const depois = await visual(bloco);
  expect(depois.sobe).toBe("none");
  expect(depois.sombra).toBe(antes.sombra);
  expect(depois.largura).toBe(antes.largura);
  expect(depois.altura).toBe(antes.altura);

  const atendimento = await abrirAtendimentos(page, pessoa.nome);
  await expect(atendimento).toBeVisible();
  const parado = await visual(atendimento);
  expect(parado.sobe).toBe("none");
  expect(parado.sombra).toBe("none");
});
