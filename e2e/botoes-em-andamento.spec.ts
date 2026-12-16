import { readFileSync } from "node:fs";

import { expect, test, type Locator, type Page } from "@playwright/test";

import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { agendamentoNoBanco, amanha, hoje, limparAgenda, naBahia, pessoaNoBanco, servicoDaAgenda } from "./agenda";
import { apertar } from "./entrar";
import { segurarPaginaNova } from "./espera";
import { entrarComo, semAnimacao } from "./responsivo";

// Botões que mostram a ação em andamento (issue #126; E83, E23, RNF09), pela tela, como a pessoa usaria.

type Chave = "adm" | "editar";
const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<Chave, PessoaDeTeste>;

const SEM_CONEXAO = "Sem conexão com o servidor. Confira a internet e tente de novo.";

/** As server actions (cabeçalho next-action) falham como se a internet tivesse caído; o resto da página segue. */
async function semInternetNasAcoes(page: Page) {
  await page.route("**/*", (rota) => (rota.request().headers()["next-action"] ? rota.abort("internetdisconnected") : rota.fallback()));
}

test.describe("Botão em andamento · sem conexão", () => {
  test("Entrar sem conexão: o botão volta ao normal e o aviso aparece", async ({ page }) => {
    await page.goto("/painel/entrar");
    await page.getByLabel("E-mail de trabalho").fill(pessoas.adm.email);
    await page.getByLabel("Senha").fill(pessoas.adm.senha);
    await semInternetNasAcoes(page);
    const botao = page.getByRole("button", { name: "Continuar" });
    await botao.click();

    await expect(page.getByText(SEM_CONEXAO)).toBeVisible();
    await expect(botao).toBeEnabled();
    await expect(botao).not.toHaveAttribute("aria-busy");
  });

  test("Editar acesso na Equipe sem conexão: o botão volta ao normal e o aviso aparece", async ({ page }) => {
    await entrarComo(page, pessoas.adm, "/painel/equipe");
    const item = page.getByRole("menuitem", { name: /^Editar acesso/ });
    await expect(async () => {
      if (!(await item.isVisible())) await page.getByRole("button", { name: /^Ações de Elisa Editar/ }).click();
      await expect(item).toBeVisible({ timeout: 2_000 });
    }).toPass();
    await item.click();

    const modal = page.getByRole("dialog", { name: "Editar acesso" });
    await semInternetNasAcoes(page);
    const botao = modal.getByRole("button", { name: "Salvar alterações" });
    await botao.click();

    await expect(modal.getByText(SEM_CONEXAO)).toBeVisible();
    await expect(botao).toBeEnabled();
    await expect(botao).not.toHaveAttribute("aria-busy");
  });
});

const pessoasDaAgenda = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"atd" | "admAtd", PessoaDeTeste>;

/** As server actions enviadas, pelo id de cada uma (clique duplo não pode mandar a mesma duas vezes). */
function contarAcoes(page: Page) {
  const enviadas: string[] = [];
  page.on("request", (pedido) => {
    const acao = pedido.headers()["next-action"];
    if (acao) enviadas.push(acao);
  });
  return enviadas;
}

/** O botão gira, avisa o leitor de tela e não muda de altura (nem quebra a linha); com “reduzir movimento”, o ícone fica parado. */
async function conferirGirando(page: Page, botao: Locator, alturaAntes: number) {
  await expect(botao).toHaveAttribute("aria-busy", "true");
  const icone = botao.locator("[data-girando]");
  await expect(icone).toBeVisible();
  expect(await icone.evaluate((e) => getComputedStyle(e).animationName)).toBe("spin");
  expect((await botao.boundingBox())!.height).toBe(alturaAntes);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await icone.evaluate((e) => getComputedStyle(e).animationName)).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
}

test.describe("Botão em andamento na Agenda", { tag: "@responsivo" }, () => {
  test.beforeEach(() => limparAgenda());
  test.afterAll(() => limparAgenda());

  test("presença: só o botão tocado gira, o outro espera, e o clique duplo registra uma vez só", async ({ page, hasTouch }) => {
    const servico = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoasDaAgenda.atd.id] });
    const iara = await pessoaNoBanco("Iara Espera");
    await agendamentoNoBanco(servico.id, iara.id, new Date(Math.max(Date.now() - 20 * 60_000, naBahia(hoje(), "00:00").getTime())));

    await entrarComo(page, pessoasDaAgenda.atd, "/painel/agenda", { toque: hasTouch });
    await page.getByLabel("Mostrar").selectOption("meus");
    await page.waitForLoadState("networkidle");
    await apertar(page.getByRole("button", { name: new RegExp(`^${iara.nome} · `) }).locator("visible=true"), hasTouch);
    const detalhe = page.getByRole("dialog");
    await expect(detalhe.getByText("Histórico", { exact: true })).toBeVisible();
    await semAnimacao(page);

    const atendido = detalhe.getByRole("button", { name: "Atendido", exact: true });
    const faltou = detalhe.getByRole("button", { name: "Faltou", exact: true });
    const altura = (await atendido.boundingBox())!.height;
    const enviadas = contarAcoes(page);
    const soltar = await segurarPaginaNova(page);
    if (hasTouch) {
      await atendido.tap();
      await atendido.tap({ force: true });
    } else await atendido.dblclick();

    await conferirGirando(page, atendido, altura);
    await expect(faltou).toBeDisabled();
    await expect(faltou).not.toHaveAttribute("aria-busy");
    await soltar();
    await expect(detalhe.getByRole("list", { name: "Histórico do atendimento" }).getByText("Presença registrada: Atendido")).toBeVisible();
    // A primeira é a presença; depois dela, o detalhe é lido de novo (outra ação).
    expect(enviadas.filter((acao) => acao === enviadas[0])).toHaveLength(1);
  });

  test("bloquear e remover o bloqueio: o botão da ação gira e o de cancelar nunca", async ({ page, hasTouch }) => {
    const servico = await servicoDaAgenda("Passe Livre");
    const dia = amanha();
    await entrarComo(page, pessoasDaAgenda.admAtd, "/painel/agenda/bloqueios", { toque: hasTouch });

    await apertar(page.getByRole("button", { name: "Bloquear horário" }).locator("visible=true"), hasTouch);
    const painel = page.getByRole("dialog");
    await painel.getByRole("checkbox", { name: servico.nome }).check();
    await painel.getByLabel("De *").fill(dia);
    await painel.getByLabel("Até *").fill(dia);
    await painel.getByLabel("Motivo *").fill("Feriado municipal");
    // O rótulo vira “Conferindo…” durante a espera: o botão é achado pelo tipo.
    const bloquear = painel.locator("button[type=submit]");
    const cancelar = painel.getByRole("button", { name: "Cancelar" });
    let altura = (await bloquear.boundingBox())!.height;
    let soltar = await segurarPaginaNova(page);
    await apertar(bloquear, hasTouch);
    await conferirGirando(page, bloquear, altura);
    await expect(cancelar).not.toHaveAttribute("aria-busy");
    await soltar();
    await expect(page.getByText("Horário bloqueado.", { exact: true })).toBeVisible();
    await page.unrouteAll({ behavior: "wait" });

    const item = page.getByRole("list", { name: "Bloqueios" }).getByRole("listitem");
    await apertar(item.getByRole("button", { name: /^Remover/ }), hasTouch);
    const confirmacao = page.getByRole("alertdialog", { name: "Remover o bloqueio?" });
    await semAnimacao(page);
    const remover = confirmacao.locator("button[data-variant=perigo]");
    await expect(remover).toHaveText("Remover bloqueio");
    altura = (await remover.boundingBox())!.height;
    soltar = await segurarPaginaNova(page);
    await apertar(remover, hasTouch);
    await conferirGirando(page, remover, altura);
    await expect(confirmacao.getByRole("button", { name: "Manter" })).not.toHaveAttribute("aria-busy");
    await soltar();
    await expect(page.getByText("Bloqueio removido. O horário voltou a ficar livre.")).toBeVisible();
    await expect(item).toHaveCount(0);
  });
});
