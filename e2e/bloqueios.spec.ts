import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { agendamentoNoBanco, agendamentoPeloId, amanha, limparAgenda, naBahia, pessoaNoBanco, servicoDaAgenda } from "./agenda";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { apertar } from "./entrar";
import { consultar } from "./radio";
import { entrarComo, semAnimacao, semRolagemLateral } from "./responsivo";

// Bloqueios de horário (RN35, E68) pela tela: a aba Bloqueios em Agendamentos, o “Bloquear horário” com a
// prévia de quem será cancelado, o passo de avisar cada pessoa e a remoção com confirmação. O banco só monta
// o que já existia e confere o resultado.

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "atd" | "admAtd" | "com", PessoaDeTeste>;

test.beforeEach(() => limparAgenda());
test.afterAll(() => limparAgenda());

const painel = (page: Page) => page.getByRole("dialog");

/** Abre a aba Bloqueios pelas abas de Agendamentos e o painel “Bloquear horário”. */
async function abrirBloquear(page: Page, toque = false) {
  await apertar(page.getByRole("link", { name: "Bloqueios" }), toque);
  await expect(page).toHaveURL(/\/painel\/agenda\/bloqueios$/);
  await apertar(page.getByRole("button", { name: "Bloquear horário" }).locator("visible=true"), toque);
  await expect(painel(page).getByRole("heading", { name: "Bloquear horário" })).toBeVisible();
}

test("o Atendimento bloqueia uma faixa: a prévia mostra quem cai, cancela com o motivo e leva a avisar", async ({ page }) => {
  const meu = await servicoDaAgenda("Salão masculino", { responsaveis: [pessoas.atd.id] });
  const deOutro = await servicoDaAgenda("Salão de outra pessoa");
  const ivo = await pessoaNoBanco("Ivo Bloqueio");
  const dia = amanha();
  const afetado = await agendamentoNoBanco(meu.id, ivo.id, naBahia(dia, "14:30"));
  const fora = await agendamentoNoBanco(meu.id, (await pessoaNoBanco("Jane Fora")).id, naBahia(dia, "16:00"));

  await entrarComo(page, pessoas.atd, "/painel/agenda");
  await abrirBloquear(page);
  // Só os serviços em que é responsável.
  await expect(painel(page).getByRole("checkbox", { name: meu.nome })).toBeVisible();
  await expect(painel(page).getByRole("checkbox", { name: deOutro.nome })).toHaveCount(0);

  await painel(page).getByRole("checkbox", { name: meu.nome }).check();
  await painel(page).getByLabel("De *").fill(dia);
  await painel(page).getByLabel("Até *").fill(dia);
  await painel(page).getByRole("checkbox", { name: "Dia inteiro" }).uncheck();
  await painel(page).getByLabel("Das *").fill("14:00");
  await painel(page).getByLabel("Até as *").fill("16:00");

  // Sem motivo, não segue.
  await painel(page).getByRole("button", { name: "Bloquear horário" }).click();
  await expect(painel(page).getByText("Escreva o motivo do bloqueio.")).toBeVisible();
  await expect(painel(page).getByLabel("Motivo *")).toBeFocused();
  await painel(page).getByLabel("Motivo *").fill("Profissional em curso");
  await painel(page).getByRole("button", { name: "Bloquear horário" }).click();

  // A prévia: só o das 14h30 (o das 16h00 fica fora da faixa).
  await expect(painel(page).getByRole("heading", { name: "Cancelar 1 atendimento?" })).toBeVisible();
  const previa = painel(page).getByRole("list", { name: "Atendimentos que serão cancelados" });
  await expect(previa.getByText(ivo.nome)).toBeVisible();
  await expect(previa.getByRole("listitem")).toHaveCount(1);
  expect((await agendamentoPeloId(afetado)).estado).toBe("confirmado");

  await painel(page).getByRole("button", { name: "Bloquear e cancelar 1 atendimento" }).click();
  await expect(page.getByText("Horário bloqueado e 1 atendimento cancelado.")).toBeVisible();
  await expect(painel(page).getByRole("heading", { name: "Avise as pessoas" })).toBeVisible();
  const whatsapp = painel(page).getByRole("link", { name: `WhatsApp para ${ivo.nome}, abre em outra aba` });
  await expect(whatsapp).toHaveAttribute("href", /^https:\/\/wa\.me\/5577911112222\?text=.*Profissional%20em%20curso/);
  await painel(page).getByRole("button", { name: "Concluir" }).click();
  await expect(painel(page)).toBeHidden();

  // A lista mostra o bloqueio, e o banco confere.
  const item = page.getByRole("list", { name: "Bloqueios" }).getByRole("listitem");
  await expect(item).toHaveCount(1);
  await expect(item).toContainText("14h00 às 16h00");
  await expect(item).toContainText("Profissional em curso");
  await expect(item).toContainText("1 atendimento cancelado");
  expect(await agendamentoPeloId(afetado)).toMatchObject({ estado: "cancelado", cancelado_por_tipo: "bloqueio", motivo_cancelamento: "Profissional em curso" });
  expect((await agendamentoPeloId(fora)).estado).toBe("confirmado");

  // Na agenda do dia, o horário aparece bloqueado com o motivo.
  await page.goto(`/painel/agenda?dia=${dia}`);
  await expect(page.getByTestId("bloqueado").filter({ hasText: "Profissional em curso" }).locator("visible=true").first()).toContainText("Bloqueado até 16:00");
});

test("sem atendimento no período, bloqueia direto; remover pede confirmação e o horário volta", async ({ page }) => {
  const servico = await servicoDaAgenda("Passe Livre");
  const dia = amanha();

  await entrarComo(page, pessoas.admAtd, "/painel/agenda/bloqueios");
  // Vazio com ícone, frase e ação (E23).
  await expect(page.getByText("Nenhum horário bloqueado de hoje em diante.")).toBeVisible();
  await page.getByRole("button", { name: "Bloquear horário" }).click();
  await painel(page).getByRole("checkbox", { name: servico.nome }).check();
  await painel(page).getByLabel("De *").fill(dia);
  await painel(page).getByLabel("Até *").fill(dia);
  await painel(page).getByLabel("Motivo *").fill("Feriado municipal");
  await painel(page).getByRole("button", { name: "Bloquear horário" }).click();
  await expect(page.getByText("Horário bloqueado.", { exact: true })).toBeVisible();
  await expect(painel(page)).toBeHidden();
  const item = page.getByRole("list", { name: "Bloqueios" }).getByRole("listitem");
  await expect(item).toContainText("Dia inteiro");

  await item.getByRole("button", { name: /^Remover/ }).click();
  const confirmacao = page.getByRole("alertdialog", { name: "Remover o bloqueio?" });
  await expect(confirmacao).toBeVisible();
  await confirmacao.getByRole("button", { name: "Manter" }).click();
  await expect(item).toHaveCount(1);

  await item.getByRole("button", { name: /^Remover/ }).click();
  await confirmacao.getByRole("button", { name: "Remover bloqueio" }).click();
  await expect(page.getByText("Bloqueio removido. O horário voltou a ficar livre.")).toBeVisible();
  await expect(page.getByText("Nenhum horário bloqueado de hoje em diante.")).toBeVisible();
  const [linha] = await consultar((sql) => sql<{ removido_em: Date | null }[]>`
    select b.removido_em from bloqueio b join bloqueio_servico bs on bs.bloqueio_id = b.id where bs.servico_id = ${servico.id}`);
  expect(linha!.removido_em).not.toBeNull();
});

test("a Comunicação não tem a aba e o servidor nega a página (403)", async ({ page }) => {
  await entrarComo(page, pessoas.com, "/painel");
  const resposta = await page.goto("/painel/agenda/bloqueios");
  expect(resposta?.status()).toBe(403);
});

test.describe("Bloqueios no celular", { tag: "@responsivo" }, () => {
  test("bloqueia o dia inteiro pela folha de baixo, sem rolagem lateral e com alvos de toque", async ({ page, hasTouch }) => {
    const servico = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
    const dia = amanha();

    await entrarComo(page, pessoas.atd, "/painel/agenda", { toque: hasTouch });
    await abrirBloquear(page, hasTouch);
    await semRolagemLateral(page);
    if (hasTouch) {
      await semAnimacao(page);
      const pequenos = await page.evaluate(alvosDeToquePequenos, RESPONSIVO.alvoDeToque);
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }
    // Com um serviço só, ele já vem marcado.
    await expect(painel(page).getByRole("checkbox", { name: servico.nome })).toBeChecked();
    await painel(page).getByLabel("De *").fill(dia);
    await painel(page).getByLabel("Até *").fill(dia);
    await painel(page).getByLabel("Motivo *").fill("Folga do profissional");
    await apertar(painel(page).getByRole("button", { name: "Bloquear horário" }), hasTouch);
    await expect(painel(page)).toBeHidden();
    await expect(page.getByRole("list", { name: "Bloqueios" }).getByRole("listitem")).toContainText("Folga do profissional");
    await semRolagemLateral(page);
  });
});
