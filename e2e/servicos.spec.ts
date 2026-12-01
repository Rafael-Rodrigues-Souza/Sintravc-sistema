import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { apertar } from "./entrar";
import { consultar } from "./radio";
import { entrarComo, semAnimacao, semRolagemLateral } from "./responsivo";
import { limparServicos, MARCA_SERVICOS, servicoNoBanco, servicoPeloNome } from "./servicos";

// Serviços do sindicato no painel (RF61, RF62, RN19, E66) pela tela, como cada pessoa usaria: o
// Administrador geral cria e liga no site, o Atendimento muda os horários dos seus, o ADM
// Atendimento só consulta e a Comunicação não entra. O banco só é lido para conferir o resultado e,
// antes de cada teste, para começar sem serviços. A página Benefícios fica no site-beneficios.spec.

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "com" | "atd" | "admCom" | "admAtd", PessoaDeTeste>;

// Os serviços deste spec terminam em “ e2e” (MARCA_SERVICOS): só eles são apagados.
test.beforeEach(() => limparServicos(MARCA_SERVICOS));
test.afterAll(() => limparServicos(MARCA_SERVICOS));

const cartao = (page: Page, nome: string) => page.getByTestId("cartao-servico").filter({ has: page.getByRole("heading", { name: nome, exact: true }) });

async function acoesNaAtividade(id: string) {
  const linhas = await consultar((sql) => sql<{ acao: string; ator_id: string }[]>`select acao, ator_id from atividade where alvo_id = ${id} order by id`);
  return linhas.map((l) => l.acao);
}

test("CA-US32.1 · o ADM cria um serviço com horários e responsável, pelo mouse e pelo teclado", async ({ page }) => {
  await entrarComo(page, pessoas.adm, "/painel/servicos");
  await expect(page.getByRole("heading", { level: 1, name: "Serviços" })).toBeVisible();
  // Vazio (E23): ícone, frase e a ação.
  await expect(page.getByText("Nenhum serviço cadastrado ainda.")).toBeVisible();

  const novo = page.getByRole("button", { name: "Novo serviço" }).first();
  await novo.click();
  const formulario = page.getByRole("dialog", { name: "Novo serviço" });

  // Sem nome: a mensagem fica no campo, com o foco nele.
  await formulario.getByRole("button", { name: "Criar serviço" }).click();
  await expect(formulario.getByText("Informe o nome do serviço.")).toBeVisible();
  await expect(formulario.getByLabel("Nome *")).toBeFocused();

  await formulario.getByLabel("Nome *").fill("Assessoria jurídica e2e");
  await formulario.getByLabel("Descrição para o associado").fill("Orientação sobre direitos trabalhistas.");
  // Ícone: grupo de opções; as setas mudam a escolha. A tecla fica apertada um instante, como a de
  // uma pessoa: o Radix move o foco no quadro seguinte e só escolhe se a seta ainda estiver apertada.
  await formulario.getByRole("radio", { name: "Balança" }).click();
  await page.keyboard.press("ArrowRight", { delay: 80 });
  await expect(formulario.getByRole("radio", { name: "Estetoscópio" })).toBeChecked();
  await page.keyboard.press("ArrowLeft", { delay: 80 });
  await expect(formulario.getByRole("radio", { name: "Balança" })).toBeChecked();

  await formulario.getByLabel("Duração *").selectOption({ label: "45 min" });
  await formulario.getByLabel("Atendimentos ao mesmo tempo *").fill("2");
  await formulario.getByText("Limitar por mês", { exact: true }).click();
  await formulario.getByRole("button", { name: "Aumentar o limite" }).click();
  await expect(formulario.getByLabel("Vezes por mês")).toHaveValue("2");

  // Segunda: liga o dia, ajusta a faixa e acrescenta a da tarde.
  await formulario.getByRole("switch", { name: "Segunda" }).click();
  await formulario.getByLabel("Segunda, faixa 1, início").fill("08:00");
  await formulario.getByLabel("Segunda, faixa 1, fim").fill("12:00");
  await formulario.getByRole("button", { name: "Adicionar faixa em segunda" }).click();
  await formulario.getByLabel("Segunda, faixa 2, início").fill("14:00");
  await formulario.getByLabel("Segunda, faixa 2, fim").fill("17:00");
  // Terça ligada e desligada de novo: não fica faixa.
  await formulario.getByRole("switch", { name: "Terça" }).click();
  await formulario.getByRole("switch", { name: "Terça" }).click();
  await expect(formulario.getByRole("switch", { name: "Terça" })).toHaveAttribute("aria-checked", "false");

  await formulario.getByRole("checkbox", { name: pessoas.atd.nome }).click();
  await formulario.getByLabel("Local").fill("Sede do sindicato, sala 2");
  await formulario.getByRole("switch", { name: "Aparece no site" }).click();
  await formulario.getByRole("button", { name: "Criar serviço" }).click();

  await expect(page.getByText("Serviço criado: já está na página Benefícios")).toBeVisible();
  await expect(formulario).toBeHidden();
  const item = cartao(page, "Assessoria jurídica e2e");
  await expect(item).toContainText("Seg · 8h às 12h e 14h às 17h");
  await expect(item).toContainText("45 min");
  await expect(item).toContainText("2 ao mesmo tempo");
  await expect(item).toContainText("2 por mês");
  await expect(item).toContainText(`Responsável: ${pessoas.atd.nome}`);
  await expect(item.getByRole("switch", { name: /Aparece no site/ })).toHaveAttribute("aria-checked", "true");

  const gravado = await servicoPeloNome("Assessoria jurídica e2e");
  expect(gravado).toMatchObject({ aberto_no_site: true, duracao_min: 45, icone: "Scale", limite_mensal: 2, local: "Sede do sindicato, sala 2" });
  expect(gravado!.faixas).toEqual(["1 08:00-12:00", "1 14:00-17:00"]);
  expect(gravado!.responsaveis).toEqual([pessoas.atd.id]);
  expect(await acoesNaAtividade(gravado!.id)).toEqual(["servico.criar"]);

  // Esc fecha o painel e o foco volta ao botão que o abriu.
  await page.getByRole("button", { name: "Novo serviço" }).first().click();
  await expect(page.getByRole("dialog", { name: "Novo serviço" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Novo serviço" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Novo serviço" }).first()).toBeFocused();
});

test("faixas que se sobrepõem: a mensagem fica no dia, e nada é gravado", async ({ page }) => {
  await servicoNoBanco({ nome: "Salão feminino e2e", horarios: [{ dia: 3, inicio: "08:00", fim: "12:00" }] });
  await entrarComo(page, pessoas.adm, "/painel/servicos");
  await cartao(page, "Salão feminino e2e").getByRole("button", { name: /Editar/ }).click();
  const formulario = page.getByRole("dialog", { name: "Editar serviço" });
  await formulario.getByRole("button", { name: "Adicionar faixa em quarta" }).click();
  await formulario.getByLabel("Quarta, faixa 2, início").fill("11:00");
  await formulario.getByLabel("Quarta, faixa 2, fim").fill("13:00");
  await formulario.getByRole("button", { name: "Salvar serviço" }).click();
  await expect(formulario.getByTestId("dia-3").getByRole("alert")).toHaveText("Quarta: as faixas não podem se sobrepor.");
  await expect(formulario.getByRole("switch", { name: "Quarta" })).toBeFocused();
  expect((await servicoPeloNome("Salão feminino e2e"))!.faixas).toEqual(["3 08:00-12:00"]);
});

test("CA-US32.1 · desligar “Aparece no site” na lista: o serviço fica salvo, fora do site; o indisponível tem o selo", async ({ page }) => {
  await servicoNoBanco({ nome: "Salão masculino e2e" });
  await servicoNoBanco({ nome: "Marcação de exames e2e", indisponivel: true });
  await entrarComo(page, pessoas.adm, "/painel/servicos");

  await expect(cartao(page, "Marcação de exames e2e").getByText("Indisponível", { exact: true })).toBeVisible();

  const interruptor = cartao(page, "Salão masculino e2e").getByRole("switch", { name: /Aparece no site/ });
  await interruptor.click();
  await expect(page.getByText("Salão masculino e2e saiu do site. Só a equipe vê.")).toBeVisible();
  await expect(interruptor).toHaveAttribute("aria-checked", "false");
  expect(await servicoPeloNome("Salão masculino e2e")).toMatchObject({ aberto_no_site: false });
});

test("CA-US37.1 · o Atendimento muda os horários do seu serviço; o de outro é Somente consulta", async ({ page }) => {
  await servicoNoBanco({ nome: "Salão feminino e2e", responsaveis: [pessoas.atd.id], horarios: [{ dia: 1, inicio: "08:00", fim: "12:00" }] });
  await servicoNoBanco({ nome: "Assessoria jurídica e2e" });

  // Sem Visão geral, o Atendimento entra na Agenda (agenda.spec.ts); aqui, vai direto a Serviços.
  await entrarComo(page, pessoas.atd, "/painel/servicos");
  await expect(page).toHaveURL(/\/painel\/servicos$/);
  await expect(page.getByRole("heading", { level: 1, name: "Serviços" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Novo serviço" })).toHaveCount(0);

  const outro = cartao(page, "Assessoria jurídica e2e");
  await expect(outro.getByText("Somente consulta")).toBeVisible();
  await expect(outro.getByRole("button")).toHaveCount(0);
  await expect(outro.getByRole("switch")).toHaveCount(0);

  const meu = cartao(page, "Salão feminino e2e");
  await expect(meu).toContainText(`Responsável: ${pessoas.atd.nome} (você)`);
  await meu.getByRole("button", { name: /Editar horários/ }).click();
  const formulario = page.getByRole("dialog", { name: "Editar serviço" });
  // O que é do ADM aparece travado (RN19).
  await expect(formulario.getByRole("heading", { name: "Definido pelo Administrador geral" })).toBeVisible();
  await expect(formulario.getByLabel("Nome *")).toHaveCount(0);
  await expect(formulario.getByRole("switch", { name: "Aparece no site" })).toHaveCount(0);

  await formulario.getByRole("switch", { name: "Sábado" }).click();
  await formulario.getByLabel("Sábado, faixa 1, fim").fill("11:00");
  await formulario.getByLabel("Duração *").selectOption({ label: "1 h" });
  await formulario.getByRole("button", { name: "Salvar serviço" }).click();
  await expect(page.getByText("Serviço salvo")).toBeVisible();
  await expect(meu).toContainText("Sáb · 8h às 11h");

  const gravado = await servicoPeloNome("Salão feminino e2e");
  expect(gravado).toMatchObject({ duracao_min: 60 });
  expect(gravado!.faixas).toEqual(["1 08:00-12:00", "6 08:00-11:00"]);
  expect(await acoesNaAtividade(gravado!.id)).toEqual(["servico.editar"]);
});

test("ADM Atendimento: abre Serviços e só consulta todos", async ({ page }) => {
  await servicoNoBanco({ nome: "Salão feminino e2e", responsaveis: [pessoas.atd.id] });
  await entrarComo(page, pessoas.admAtd, "/painel/servicos");
  await expect(page).toHaveURL(/\/painel\/servicos$/);
  await expect(page.getByText("Você consulta todos os serviços.", { exact: false })).toBeVisible();
  const item = cartao(page, "Salão feminino e2e");
  await expect(item.getByText("Somente consulta")).toBeVisible();
  await expect(item.getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Novo serviço" })).toHaveCount(0);
});

for (const chave of ["com", "admCom"] as const) {
  test(`RN08 · ${chave === "com" ? "a Comunicação" : "o ADM Comunicação"} não vê Serviços no menu e o servidor nega (403)`, async ({ page }) => {
    await entrarComo(page, pessoas[chave], "/painel");
    await expect(page.getByRole("link", { name: "Serviços", exact: true })).toHaveCount(0);
    const resposta = await page.goto("/painel/servicos");
    expect(resposta?.status()).toBe(403);
    await expect(page.getByRole("heading", { name: "Você não tem acesso a esta área" })).toBeVisible();
  });
}

test.describe("Serviços no celular", { tag: "@responsivo" }, () => {
  test("o Atendimento muda os horários na folha de baixo, sem rolagem lateral e com alvos de toque", async ({ page, hasTouch }) => {
    await servicoNoBanco({ nome: "Salão feminino e2e", responsaveis: [pessoas.atd.id], local: "Sede, 1º andar", horarios: [{ dia: 1, inicio: "08:00", fim: "12:00" }] });
    await servicoNoBanco({ nome: "Assessoria jurídica e2e", indisponivel: true });
    await entrarComo(page, pessoas.atd, "/painel/servicos", { toque: hasTouch });
    await expect(cartao(page, "Assessoria jurídica e2e").getByText("Somente consulta")).toBeVisible();
    await semRolagemLateral(page);
    if (hasTouch) {
      await semAnimacao(page);
      const pequenos = await page.evaluate(alvosDeToquePequenos, RESPONSIVO.alvoDeToque);
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }

    await apertar(cartao(page, "Salão feminino e2e").getByRole("button", { name: /Editar horários/ }), hasTouch);
    const formulario = page.getByRole("dialog", { name: "Editar serviço" });
    await expect(formulario.getByRole("heading", { name: "Editar serviço" })).toBeVisible();
    await apertar(formulario.getByRole("switch", { name: "Quinta" }), hasTouch);
    await expect(formulario.getByLabel("Quinta, faixa 1, início")).toBeVisible();
    await semRolagemLateral(page);
    // A folha esconde o que passa da borda (sem rolagem lateral): o interruptor e o “tirar a faixa”
    // precisam caber dentro dela.
    const folha = (await formulario.boundingBox())!;
    for (const alvo of [formulario.getByRole("switch", { name: "Quinta" }), formulario.getByRole("button", { name: "Tirar a faixa 1 de quinta" })]) {
      const caixa = (await alvo.boundingBox())!;
      expect(caixa.x + caixa.width).toBeLessThanOrEqual(folha.x + folha.width);
    }
    if (hasTouch) {
      await semAnimacao(page);
      const noFormulario = await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: '[role="dialog"]' });
      expect(noFormulario.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }
    await apertar(formulario.getByRole("button", { name: "Salvar serviço" }), hasTouch);
    await expect(page.getByText("Serviço salvo")).toBeVisible();
    expect((await servicoPeloNome("Salão feminino e2e"))!.faixas).toEqual(["1 08:00-12:00", "4 08:00-12:00"]);
  });

  test("o ADM abre “Novo serviço” na folha de baixo, sem rolagem lateral e com alvos de toque", async ({ page, hasTouch }) => {
    await entrarComo(page, pessoas.adm, "/painel/servicos", { toque: hasTouch });
    await apertar(page.getByRole("button", { name: "Novo serviço" }).first(), hasTouch);
    const formulario = page.getByRole("dialog", { name: "Novo serviço" });
    await expect(formulario.getByRole("heading", { name: "Novo serviço" })).toBeVisible();
    await apertar(formulario.getByRole("switch", { name: "Segunda" }), hasTouch);
    await semRolagemLateral(page);
    if (hasTouch) {
      await semAnimacao(page);
      const noFormulario = await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: '[role="dialog"]' });
      expect(noFormulario.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }
  });
});
