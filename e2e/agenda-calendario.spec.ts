import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { diaCurto, diaPorExtenso, diasDaSemanaDe } from "../src/lib/agenda/regras";
import { somarDias } from "../src/lib/datas";
import { agendamentoNoBanco, amanha, hoje, limparAgenda, naBahia, pessoaNoBanco, servicoDaAgenda } from "./agenda";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { apertar } from "./entrar";
import { entrarComo, semAnimacao, semRolagemLateral } from "./responsivo";

// A data do topo da Agenda abre o calendário do aparelho (E70): escolher um dia leva àquele dia (Dia) ou à
// semana dele (Semana); as setas e o “Hoje” continuam. Pelo teclado, os anos parciais que o Chrome forma
// (0002, 0020…) nunca chegam ao endereço, o campo não perde o foco e o Voltar volta ao dia de antes.

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"admAtd", PessoaDeTeste>;

test.beforeEach(() => limparAgenda());
test.afterAll(() => limparAgenda());

const campo = (page: Page, semana = false) => page.getByLabel(semana ? "Dia da semana mostrada" : "Dia da agenda", { exact: true });
// O h2 que anuncia o período (aria-live). Na Semana, o texto curto do celular fica junto, escondido: por isso toContainText.
/**
 * Espera o React ligar o campo. O valor já vem do servidor, então a página parece pronta antes: o que se digita
 * antes da hidratação some sem navegar.
 */
const campoPronto = (page: Page) =>
  page.waitForFunction(() => Object.keys(document.getElementById("agenda-dia-mostrado") ?? {}).some((k) => k.startsWith("__reactProps")));
const titulo = (page: Page) => page.locator("h2[aria-live]");
const diaNoEndereco = (page: Page, dia: string) => expect(page).toHaveURL(new RegExp(`[?&]dia=${dia}(&|$)`));
/** "Semana de Seg, 30/11 a Dom, 06/12": o título da Semana no computador. */
const tituloDaSemana = (dia: string) => {
  const dias = diasDaSemanaDe(dia);
  return `Semana de ${diaCurto(dias[0]!)} a ${diaCurto(dias[6]!)}`;
};

/** Um atendimento no dia, para conferir que a agenda daquele dia apareceu. */
async function atendimentoEm(dia: string, nome: string) {
  const servico = await servicoDaAgenda("Calendário");
  const pessoa = await pessoaNoBanco(nome);
  await agendamentoNoBanco(servico.id, pessoa.id, naBahia(dia, "09:00"));
  return pessoa;
}

async function mostrarTodos(page: Page) {
  const mostrar = page.getByLabel("Mostrar");
  if ((await mostrar.inputValue()) !== "todos") await mostrar.selectOption("todos");
}

test("escolher no calendário abre o dia e, na Semana, a semana dele; as setas e o Hoje continuam", async ({ page }) => {
  // Um dia do mês que vem ou depois: pelas setas seriam dezenas de cliques.
  const alvo = somarDias(hoje(), 45);
  const pessoa = await atendimentoEm(alvo, "Bia Calendário");

  await entrarComo(page, pessoas.admAtd, "/painel/agenda");

  await campoPronto(page);
  await mostrarTodos(page);
  await expect(campo(page)).toHaveValue(hoje());
  await expect(campo(page)).toHaveAttribute("min", "2000-01-01");

  await campo(page).fill(alvo);
  await diaNoEndereco(page, alvo);
  await expect(titulo(page)).toHaveText(diaPorExtenso(alvo));
  await expect(page.getByTestId("agendamento").filter({ hasText: pessoa.nome }).locator("visible=true")).toBeVisible();

  // Setas: um dia para a frente e de volta.
  await page.getByRole("link", { name: "Próximo dia" }).click();
  await diaNoEndereco(page, somarDias(alvo, 1));
  await expect(campo(page)).toHaveValue(somarDias(alvo, 1));
  await page.getByRole("link", { name: "Dia anterior" }).click();
  await diaNoEndereco(page, alvo);
  await expect(campo(page)).toHaveValue(alvo);

  // Semana: qualquer dia escolhido mostra a semana dele, de segunda a domingo.
  await page.getByRole("navigation", { name: "Período" }).getByRole("link", { name: "Semana" }).click();
  await expect(page).toHaveURL(/ver=semana/);
  const outro = somarDias(alvo, 10);
  await campo(page, true).fill(outro);
  await diaNoEndereco(page, outro);
  await expect(page).toHaveURL(/ver=semana/);
  await expect(titulo(page)).toContainText(tituloDaSemana(outro));
  await page.getByRole("link", { name: "Próxima semana" }).click();
  await diaNoEndereco(page, somarDias(outro, 7));
  await expect(titulo(page)).toContainText(tituloDaSemana(somarDias(outro, 7)));
  await page.getByRole("link", { name: "Semana anterior" }).click();
  await diaNoEndereco(page, outro);

  // Hoje volta ao começo e o botão some.
  await page.getByRole("link", { name: "Hoje", exact: true }).click();
  await expect(page).toHaveURL(/\/painel\/agenda\?ver=semana$/);
  await expect(campo(page, true)).toHaveValue(hoje());
  await expect(page.getByRole("link", { name: "Hoje", exact: true })).toHaveCount(0);
});

test("um dia além do limite para marcar dá para olhar (RN24 vale para marcar)", async ({ page }) => {
  await servicoDaAgenda("Calendário");
  const longe = somarDias(hoje(), 400);

  await entrarComo(page, pessoas.admAtd, "/painel/agenda");

  await campoPronto(page);
  await mostrarTodos(page);
  await campo(page).fill(longe);
  await diaNoEndereco(page, longe);
  await expect(titulo(page)).toHaveText(diaPorExtenso(longe));
  await expect(page.getByText(/^Este dia ainda não aceita agendamento: dá para marcar até/)).toBeVisible();
});

test("só com o teclado: nenhum ano parcial no endereço, o foco fica no campo e o Voltar volta ao dia de antes", async ({ page }) => {
  const antes = amanha();
  // Outro mês e outro ano: o Chrome forma datas no caminho e anos 0002, 0020, 0202. Dia igual ao mês (03/03),
  // porque a ordem dos pedaços do campo segue o idioma do navegador (dd/mm aqui, mm/dd no Chrome do teste).
  const [anoAntes, mesAntes] = antes.split("-").map(Number) as [number, number];
  const mes = String((mesAntes % 12) + 1).padStart(2, "0");
  const ano = String(anoAntes + 1);
  const alvo = `${ano}-${mes}-${mes}`;

  await entrarComo(page, pessoas.admAtd, `/painel/agenda?dia=${antes}`);

  await campoPronto(page);
  await expect(campo(page)).toHaveValue(antes);
  const enderecos: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) enderecos.push(frame.url());
  });

  await campo(page).focus();
  // Devagar, como uma pessoa: dá tempo de a página do caminho chegar no meio do ano.
  await campo(page).pressSequentially(`${mes}${mes}${ano}`, { delay: 200 });
  await diaNoEndereco(page, alvo);
  await expect(titulo(page)).toHaveText(diaPorExtenso(alvo));
  await expect(campo(page)).toHaveValue(alvo);
  await expect(campo(page)).toBeFocused();

  const anos = enderecos.flatMap((e) => [...e.matchAll(/[?&]dia=(\d+)-/g)].map((m) => m[1]!));
  expect(anos.filter((a) => Number(a) < 2000)).toEqual([]);
  // A lista vê as trocas de endereço feitas no navegador: sem isso, a conferência acima não provaria nada.
  expect(anos).toContain(ano);

  // Uma escolha, uma entrada no histórico: o Voltar leva ao dia de antes, e não a uma data do caminho.
  await page.goBack();
  await diaNoEndereco(page, antes);
  await expect(campo(page)).toHaveValue(antes);
  await expect(titulo(page)).toHaveText(diaPorExtenso(antes));
});

test.describe("Agenda: calendário no celular e no tablet", { tag: "@responsivo" }, () => {
  test("escolhe a data pelo campo com toque, sem rolagem lateral e com alvos de toque", async ({ page, hasTouch }) => {
    // Falha proposital do teste do E77 (#105): só no celular-pequeno. Não mesclar.
    expect(test.info().project.name, "falha proposital do E77").not.toBe("celular-pequeno");
    const alvo = somarDias(hoje(), 40);
    const pessoa = await atendimentoEm(alvo, "Caio Calendário");

    await entrarComo(page, pessoas.admAtd, "/painel/agenda", { toque: hasTouch });

    await campoPronto(page);
    await mostrarTodos(page);
    await semRolagemLateral(page);
    if (hasTouch) {
      await semAnimacao(page);
      const pequenos = await page.evaluate(alvosDeToquePequenos, RESPONSIVO.alvoDeToque);
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }

    await apertar(campo(page), hasTouch);
    await campo(page).fill(alvo);
    await diaNoEndereco(page, alvo);
    await expect(titulo(page)).toHaveText(diaPorExtenso(alvo));
    await expect(page.getByTestId("agendamento").filter({ hasText: pessoa.nome }).locator("visible=true")).toBeVisible();
    await semRolagemLateral(page);

    await apertar(page.getByRole("link", { name: "Próximo dia" }), hasTouch);
    await diaNoEndereco(page, somarDias(alvo, 1));
    await expect(campo(page)).toHaveValue(somarDias(alvo, 1));
  });
});
