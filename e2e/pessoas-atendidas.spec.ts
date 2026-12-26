import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { agendamentosDo, amanha, atividadesDoAlvo, dependenteNoBanco, limparAgenda, MARCA_PESSOA, pessoaNoBanco, pessoaPeloNome, servicoDaAgenda } from "./agenda";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { apertar } from "./entrar";
import { entrarComo, linhasDoTexto, semAnimacao, semRolagemLateral } from "./responsivo";

// A aba Pessoas atendidas (E67) pela tela: buscar por nome sem acento, pelo celular com máscara e pela
// matrícula; editar o titular (a Atividade leva o de/para); acrescentar e editar um dependente; e
// “Agendar” abre o Novo agendamento já com a pessoa. O banco só monta o cadastro inicial e confere o resultado.

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "atd" | "admAtd" | "com", PessoaDeTeste>;

test.beforeEach(() => limparAgenda());
test.afterAll(() => limparAgenda());

const formulario = (page: Page, titulo: string) => page.getByRole("dialog", { name: titulo });

/** A linha (computador) ou o cartão (celular) do titular, o que estiver na tela. */
const doTitular = (page: Page, nome: string) => page.locator('[data-testid="linha-pessoa"], [data-testid="cartao-pessoa"]').filter({ hasText: nome }).locator("visible=true");

async function buscar(page: Page, termo: string) {
  await page.getByLabel("Buscar pessoa").fill(termo);
  await expect(page).toHaveURL(new RegExp(`busca=${encodeURIComponent(termo).replace(/[()]/g, "\\$&")}`));
  await expect(page.getByRole("status").filter({ hasText: /titular|Ninguém/ })).not.toHaveText("Buscando…");
}

test("acha por nome sem acento, celular com máscara e matrícula; edita o titular com de/para na Atividade", async ({ page }) => {
  const jose = await pessoaNoBanco("José Pêssego", { matricula: "MAT-E2E-77", celular: "77988776655" });
  await pessoaNoBanco("Outra Pessoa", { celular: "77911112222" });

  await entrarComo(page, pessoas.admAtd, "/painel/agenda");
  await page.getByRole("link", { name: "Pessoas atendidas" }).click();
  await expect(page.getByRole("link", { name: "Pessoas atendidas" })).toHaveAttribute("aria-current", "page");

  for (const termo of ["jose pessego", "(77) 98877-6655", "mat-e2e-77"]) {
    await buscar(page, termo);
    await expect(page.getByText("1 titular encontrado.")).toBeVisible();
    await expect(doTitular(page, jose.nome)).toBeVisible();
  }
  await buscar(page, "ninguem-com-este-nome");
  await expect(page.getByText("Ninguém encontrado com essa busca. Confira o nome, o celular ou a matrícula.")).toBeVisible();
  await page.getByRole("button", { name: "Limpar a busca" }).click();
  await expect(page.getByLabel("Buscar pessoa")).toHaveValue("");

  await buscar(page, "jose pessego");
  await doTitular(page, jose.nome).getByRole("button", { name: `Editar ${jose.nome}` }).click();
  const editar = formulario(page, "Editar cadastro");
  await expect(editar.getByLabel("Celular *")).toHaveValue("(77) 98877-6655");
  await editar.getByLabel("Empresa *").fill("Rota Sul");
  await editar.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText(`Cadastro atualizado: ${jose.nome}.`)).toBeVisible();
  await expect(editar).toBeHidden();
  await expect(doTitular(page, jose.nome)).toContainText("Rota Sul");

  const atividades = await atividadesDoAlvo(jose.id);
  expect(atividades.map((a) => a.acao)).toEqual(["pessoa_atendida.editar"]);
  expect(atividades[0]!.detalhe).toEqual({ empresa: { de: "Viação e2e", para: "Rota Sul" } });
});

test("a 1280 px, a tabela deixa o espaço para o nome: até 3 linhas, sem rolagem lateral (E97)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  // Com um serviço, aparece “Agendar”: é a linha com mais botões e menos espaço para o nome.
  await servicoDaAgenda("Salão feminino");
  const maria = await pessoaNoBanco("Maria Aparecida dos Santos Oliveira", { matricula: "MAT-E2E-1280", celular: "77988776655" });
  await entrarComo(page, pessoas.admAtd, "/painel/agenda/pessoas?busca=mat-e2e-1280");
  const linha = page.getByTestId("linha-pessoa");
  expect(await linhasDoTexto(linha.getByText(maria.nome).first())).toBeLessThanOrEqual(3);
  for (const texto of ["(77) 98877-6655", "MAT-E2E-1280"]) expect(await linhasDoTexto(linha.getByText(texto)), texto).toBe(1);
  await semRolagemLateral(page);
});

test("acrescenta um dependente, edita sem celular e agenda para ele pelo botão", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão masculino");
  const titular = await pessoaNoBanco("Marta Dependentes");
  const nomeDependente = `Caio ${MARCA_PESSOA}`;

  await entrarComo(page, pessoas.adm, "/painel/agenda/pessoas");
  await buscar(page, "marta dependentes");
  await doTitular(page, titular.nome).getByRole("button", { name: `Dependente de ${titular.nome}` }).click();
  const novo = formulario(page, "Acrescentar dependente");
  await expect(novo.getByText(`Dependente de ${titular.nome}.`)).toBeVisible();
  await novo.getByLabel("Nome *").fill(nomeDependente);
  await novo.getByRole("button", { name: "Salvar" }).click();
  await expect(novo.getByText("Escreva o parentesco", { exact: false })).toBeVisible();
  await expect(novo.getByLabel("Parentesco *")).toBeFocused();
  await novo.getByLabel("Parentesco *").fill("Filho");
  await novo.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText(`Cadastro salvo: ${nomeDependente}.`)).toBeVisible();
  await expect(doTitular(page, titular.nome)).toContainText(nomeDependente);

  const dependente = await pessoaPeloNome(nomeDependente);
  expect(dependente).toMatchObject({ titular_id: titular.id, parentesco: "Filho", celular: null });
  expect((await atividadesDoAlvo(dependente!.id))[0]!.detalhe).toEqual({ dependente_de: titular.id, parentesco: "Filho" });

  // Editar o dependente sem celular: continua dependente (o celular dele é opcional).
  await doTitular(page, titular.nome).getByRole("button", { name: `Editar ${nomeDependente}` }).click();
  const editar = formulario(page, "Editar cadastro");
  await expect(editar.getByLabel("Celular", { exact: true })).toHaveValue("");
  await editar.getByLabel("Parentesco *").fill("Enteado");
  await editar.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText(`Cadastro atualizado: ${nomeDependente}.`)).toBeVisible();
  expect(await pessoaPeloNome(nomeDependente)).toMatchObject({ titular_id: titular.id, parentesco: "Enteado", celular: null });

  await doTitular(page, titular.nome).getByRole("link", { name: `Agendar para ${nomeDependente}` }).click();
  const painel = page.getByRole("dialog", { name: "Novo agendamento" });
  await expect(painel.getByRole("button", { name: "Trocar a pessoa" })).toBeVisible();
  await expect(painel.getByRole("radio", { name: new RegExp(nomeDependente) })).toBeChecked();
  await painel.getByLabel("Serviço *").selectOption({ label: servico.nome });
  await painel.getByLabel("Dia *").fill(amanha());
  await expect(painel.getByText("Carregando os horários…")).toBeHidden();
  await painel.getByRole("radio", { name: /^06h00/ }).click();
  await painel.getByRole("button", { name: "Confirmar agendamento" }).click();
  await expect(page.getByText(`Marcado: ${nomeDependente}`, { exact: false })).toBeVisible();
  expect((await agendamentosDo(servico.id)).map((a) => a.pessoa)).toEqual([nomeDependente]);
});

test("o Atendimento cadastra; a Comunicação não entra (403)", async ({ page, browser }) => {
  const nome = `Gilson Balcão ${MARCA_PESSOA}`;
  await entrarComo(page, pessoas.atd, "/painel/agenda/pessoas");
  await page.getByRole("button", { name: "Cadastrar pessoa" }).first().click();
  const novo = formulario(page, "Cadastrar pessoa");
  await novo.getByLabel("Nome *").fill(nome);
  await novo.getByLabel("Celular *").fill("77 99999-0000");
  await novo.getByLabel("Empresa *").fill("Viação Teste");
  await novo.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText(`Cadastro salvo: ${nome}.`)).toBeVisible();
  expect(await pessoaPeloNome(nome)).toMatchObject({ celular: "77999990000", empresa: "Viação Teste", titular_id: null });

  const outra = await browser.newPage();
  await entrarComo(outra, pessoas.com, "/painel");
  expect((await outra.goto("/painel/agenda/pessoas"))?.status()).toBe(403);
  await outra.close();
});

test.describe("Pessoas atendidas no celular", { tag: "@responsivo" }, () => {
  test("cartões com os dependentes, sem rolagem lateral; edita pela folha de baixo", async ({ page, hasTouch }) => {
    const titular = await pessoaNoBanco("Rosa Cartão Comprido de Sobrenome", { matricula: "MAT-E2E-5" });
    await dependenteNoBanco(titular.id, "Lia", "Neta");

    await entrarComo(page, pessoas.admAtd, "/painel/agenda/pessoas?busca=MAT-E2E-5", { toque: hasTouch });
    const cartao = doTitular(page, titular.nome);
    await expect(cartao).toBeVisible();
    await expect(cartao).toContainText(`Lia ${MARCA_PESSOA}`);
    await semRolagemLateral(page);
    if (hasTouch) {
      await semAnimacao(page);
      const pequenos = await page.evaluate(alvosDeToquePequenos, RESPONSIVO.alvoDeToque);
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }

    await apertar(cartao.getByRole("button", { name: `Editar ${titular.nome}` }), hasTouch);
    const editar = formulario(page, "Editar cadastro");
    await expect(editar.getByLabel("Nome *")).toHaveValue(titular.nome);
    await semRolagemLateral(page);
    await editar.getByLabel("Matrícula no sindicato").fill("MAT-E2E-6");
    await apertar(editar.getByRole("button", { name: "Salvar" }), hasTouch);
    await expect(page.getByText(`Cadastro atualizado: ${titular.nome}.`)).toBeVisible();
    expect(await pessoaPeloNome(titular.nome)).toMatchObject({ matricula: "MAT-E2E-6" });
  });
});
