import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { apertar } from "./entrar";
import { cadastrarParceiroPelaTela, diaDaqui, diaNaTela, limparBeneficios, OUTRA_CATEGORIA, parceiroNoBanco, prepararBeneficios } from "./parceiros";
import { consultar } from "./banco";
import { entrarComo, semAnimacao, semRolagemLateral, telaEstreita } from "./responsivo";

// Benefícios no painel (US28, CA-US28.1, CA-US28.2, P5, RN08, E64) pela tela, como o Administrador
// geral faria: cadastra com o logo da Mídia, agenda, arquiva, restaura e exclui. O banco só é lido
// para conferir o resultado e, antes de cada teste, para começar do zero. Este arquivo roda depois
// do midia.spec (que começa com a Mídia vazia) e apaga os logos que enviou.

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "com" | "atd", PessoaDeTeste>;

test.beforeEach(prepararBeneficios);
test.afterAll(limparBeneficios);

async function parceiroPeloNome(nome: string) {
  const [linha] = await consultar((sql) => sql<
    { id: string; estado: string; desconto_pct: number | null; desconto_nao_divulgado: boolean; publico: string; descricao: string | null; como_usar: string | null; comeca_em: Date | null; vence_em: Date | null }[]
  >`select id, estado, desconto_pct, desconto_nao_divulgado, publico, descricao, como_usar, comeca_em, vence_em from parceiro where nome = ${nome}`);
  return linha!;
}

async function acoesNaAtividade(id: string) {
  const linhas = await consultar((sql) => sql<{ acao: string }[]>`select acao from atividade where alvo_id = ${id} order by id`);
  return linhas.map((l) => l.acao);
}

const linha = (page: Page, nome: string) => page.getByTestId("linha-parceiro").filter({ hasText: nome });

test("CA-US28.1 · novo parceiro com o logo da Mídia: publica e aparece na lista como Publicado", async ({ page }) => {
  const validoAte = diaDaqui(200);
  await entrarComo(page, pessoas.adm, "/painel/beneficios");
  await expect(page.getByRole("heading", { level: 1, name: "Benefícios" })).toBeVisible();

  // Publicar sem preencher nada: a mensagem fica no campo, e o formulário não fecha.
  await page.getByRole("button", { name: "Novo parceiro" }).first().click();
  const formulario = page.getByRole("dialog").first();
  await formulario.getByLabel("Nome da empresa *").fill("Farmácia Teste");
  await formulario.getByRole("button", { name: "Publicar parceiro" }).click();
  await expect(formulario.getByText("Escolha o logo da empresa.")).toBeVisible();
  await expect(formulario.getByRole("button", { name: "Escolher logo" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(formulario).toBeHidden();

  await cadastrarParceiroPelaTela(page, {
    nome: "Farmácia Teste",
    desconto: "20",
    descricao: "Desconto em medicamentos.",
    comoUsar: "Apresente o passe físico no caixa.",
    validoAte,
    dependentes: true,
  });
  await expect(page.getByText("Parceiro publicado: já está na página Benefícios")).toBeVisible();

  const novo = linha(page, "Farmácia Teste");
  await expect(novo).toContainText("Saúde e2e · Desconto em medicamentos.");
  await expect(novo).toContainText("20% off");
  await expect(novo).toContainText(diaNaTela(validoAte));
  await expect(novo).toContainText("Publicado");
  await expect(novo.locator("img")).toHaveAttribute("src", /\/midia\/\d{4}\/\d{2}\/[0-9a-f-]+\.png$/);

  const p = await parceiroPeloNome("Farmácia Teste");
  expect(p).toMatchObject({ estado: "publicado", desconto_pct: 20, publico: "associado_dependentes", como_usar: "Apresente o passe físico no caixa." });
  expect(await acoesNaAtividade(p.id)).toEqual(["parceiro.criar", "parceiro.publicar"]);

  // E aparece em Sindicato › Benefícios, com o logo, o desconto e as regras de uso.
  await page.goto("/sindicato/beneficios");
  const cartao = page.locator(`#parceiro-${p.id}`);
  await expect(cartao.getByRole("heading", { name: "Farmácia Teste" })).toBeVisible();
  await expect(cartao.getByRole("img", { name: "Logo de Farmácia Teste" })).toBeVisible();
  await expect(cartao).toContainText("20% de desconto");
  await expect(cartao).toContainText("Apresente o passe físico no caixa.");
});

test("desconto não divulgado (E64): publica sem o valor; o painel mostra “Não divulgado” e o site, “Desconto exclusivo”", async ({ page }) => {
  await entrarComo(page, pessoas.adm, "/painel/beneficios");
  await cadastrarParceiroPelaTela(page, { nome: "Ótica Sem Valor", desconto: "não divulgar", validoAte: diaDaqui(120) });
  await expect(page.getByText("Parceiro publicado: já está na página Benefícios")).toBeVisible();
  await expect(linha(page, "Ótica Sem Valor")).toContainText("Não divulgado");

  const p = await parceiroPeloNome("Ótica Sem Valor");
  expect(p).toMatchObject({ estado: "publicado", desconto_pct: null, desconto_nao_divulgado: true });

  // No site: o selo sem o valor e nenhuma data de validade (E64).
  await page.goto("/sindicato/beneficios");
  const cartao = page.locator(`#parceiro-${p.id}`);
  await expect(cartao).toContainText("Desconto exclusivo");
  await expect(cartao).not.toContainText("%");
  await expect(cartao).not.toContainText(diaNaTela(diaDaqui(120)));
});

test("CA-US28.2 · com “Começa em” no futuro, o botão vira Agendar e o parceiro fica Agendado", async ({ page }) => {
  const comecaEm = diaDaqui(5);
  await entrarComo(page, pessoas.adm, "/painel/beneficios");
  await cadastrarParceiroPelaTela(page, { nome: "Academia Teste", desconto: "30", comecaEm }, { botao: "Agendar parceiro" });
  await expect(page.getByText(`Parceiro agendado: entra no site em ${diaNaTela(comecaEm)}`)).toBeVisible();

  const agendado = linha(page, "Academia Teste");
  await expect(agendado).toContainText("Agendado");
  await expect(agendado).toContainText(`Começa em ${diaNaTela(comecaEm)}`);
  // “Agendados” no seletor “Mostrar” (E86) mostra o parceiro com a contagem.
  await page.getByRole("combobox", { name: "Mostrar" }).selectOption({ label: "Agendados (1)" });
  await expect(page).toHaveURL(/aba=agendado/);
  await expect(linha(page, "Academia Teste")).toBeVisible();
  expect((await parceiroPeloNome("Academia Teste")).estado).toBe("agendado");
});

test("P5 · aviso das parcerias que vencem em até 30 dias, e o filtro por categoria", async ({ page }) => {
  await parceiroNoBanco({ nome: "Ótica Vencendo", validoAte: diaDaqui(10) });
  await parceiroNoBanco({ nome: "Escola Longe", validoAte: diaDaqui(90), categoria: OUTRA_CATEGORIA });
  await entrarComo(page, pessoas.adm, "/painel/beneficios");

  const aviso = page.getByTestId("parcerias-vencendo");
  await expect(aviso.getByRole("heading")).toHaveText("1 parceria vence em breve");
  await expect(aviso).toContainText(`Ótica Vencendo vence em 10 dias (${diaNaTela(diaDaqui(10))})`);
  await expect(aviso).not.toContainText("Escola Longe");

  await page.getByRole("combobox", { name: "Categoria" }).selectOption({ label: OUTRA_CATEGORIA });
  await expect(page).toHaveURL(/categoria=/);
  await expect(linha(page, "Escola Longe")).toBeVisible();
  await expect(linha(page, "Ótica Vencendo")).toHaveCount(0);

  // A contagem de cada situação é a da categoria escolhida, e trocar a situação mantém a categoria (E86).
  const mostrar = page.getByRole("combobox", { name: "Mostrar" });
  await expect(mostrar.locator("option").first()).toHaveText("Todos os parceiros (1)");
  await mostrar.selectOption({ label: "No site (1)" });
  await expect(page).toHaveURL(/aba=no_site/);
  await expect(page).toHaveURL(/categoria=/);
  await expect(linha(page, "Escola Longe")).toBeVisible();
  await page.goBack();
  await expect(mostrar).toHaveValue("");
});

test("arquivar pelo teclado, restaurar como rascunho e excluir o rascunho que nunca foi ao site", async ({ page }) => {
  const id = await parceiroNoBanco({ nome: "Limpeza Teste" });
  await parceiroNoBanco({ nome: "Rascunho Teste", estado: "rascunho" });
  await entrarComo(page, pessoas.adm, "/painel/beneficios");

  // Teclado: foco no ⋯, Enter abre o menu, Esc fecha; de novo, Arquivar e confirmar.
  const acoes = page.getByRole("button", { name: "Ações de Limpeza Teste" }).first();
  await acoes.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Arquivar" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem", { name: "Arquivar" })).toHaveCount(0);
  await expect(acoes).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Arquivar" }).click();
  const confirmar = page.getByRole("alertdialog", { name: "Arquivar Limpeza Teste?" });
  await expect(confirmar).toBeVisible();
  await confirmar.getByRole("button", { name: "Arquivar" }).click();
  await expect(page.getByText("Limpeza Teste saiu do site e foi arquivado")).toBeVisible();
  await expect(linha(page, "Limpeza Teste")).toContainText("Arquivado");

  await page.getByRole("button", { name: "Ações de Limpeza Teste" }).first().click();
  await page.getByRole("menuitem", { name: "Restaurar como rascunho" }).click();
  await expect(page.getByText("Limpeza Teste voltou para os rascunhos")).toBeVisible();
  await expect(linha(page, "Limpeza Teste")).toContainText("Rascunho");
  // Já esteve no site: não se exclui.
  await page.getByRole("button", { name: "Ações de Limpeza Teste" }).first().click();
  await expect(page.getByRole("menuitem", { name: "Excluir" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  expect(await acoesNaAtividade(id)).toEqual(["parceiro.arquivar", "parceiro.restaurar"]);

  await page.getByRole("button", { name: "Ações de Rascunho Teste" }).first().click();
  await page.getByRole("menuitem", { name: "Excluir" }).click();
  await page.getByRole("alertdialog", { name: "Excluir rascunho?" }).getByRole("button", { name: "Excluir rascunho" }).click();
  await expect(page.getByText("Rascunho excluído")).toBeVisible();
  await expect(linha(page, "Rascunho Teste")).toHaveCount(0);
});

test("RN08 · a Comunicação não vê Benefícios no menu e o servidor nega (403)", async ({ page }) => {
  await entrarComo(page, pessoas.com, "/painel");
  await expect(page.getByRole("link", { name: "Benefícios" })).toHaveCount(0);
  const resposta = await page.goto("/painel/beneficios");
  expect(resposta?.status()).toBe(403);
  await expect(page.getByRole("heading", { name: "Você não tem acesso a esta área" })).toBeVisible();
});

test.describe("Benefícios no painel, no celular", { tag: "@responsivo" }, () => {
  test("cadastrar pela folha de baixo, cartões na lista, sem rolagem lateral e com alvos de toque", async ({ page, hasTouch }) => {
    await parceiroNoBanco({ nome: "Ótica do Celular", validoAte: diaDaqui(3) });
    await entrarComo(page, pessoas.adm, "/painel/beneficios", { toque: hasTouch });
    await cadastrarParceiroPelaTela(page, { nome: "Parceiro pelo Celular", desconto: "10" }, { toque: hasTouch });
    await expect(page.getByText("Parceiro publicado: já está na página Benefícios")).toBeVisible();

    if (telaEstreita(page)) {
      await expect(page.getByTestId("cartao-parceiro").filter({ hasText: "Parceiro pelo Celular" })).toBeVisible();
      await expect(page.getByTestId("linha-parceiro").first()).toBeHidden();
    } else {
      await expect(linha(page, "Parceiro pelo Celular")).toBeVisible();
    }
    await expect(page.getByTestId("parcerias-vencendo")).toContainText("Ótica do Celular vence em 3 dias");
    // Os seletores “Mostrar” e “Categoria” (E86) entram na conta dos alvos de toque abaixo.
    await expect(page.getByRole("combobox", { name: "Mostrar" })).toBeVisible();
    await semRolagemLateral(page);
    if (hasTouch) {
      await expect(page.getByText("Parceiro publicado: já está na página Benefícios")).toBeHidden({ timeout: 10_000 });
      await semAnimacao(page);
      const pequenos = await page.evaluate(alvosDeToquePequenos, RESPONSIVO.alvoDeToque);
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }

    // O formulário também cabe, sem rolagem lateral, com os alvos de toque.
    await apertar(page.getByRole("button", { name: "Novo parceiro" }).first(), hasTouch);
    await expect(page.getByRole("dialog").first().getByRole("heading", { name: "Novo parceiro" })).toBeVisible();
    await semRolagemLateral(page);
    if (hasTouch) {
      await semAnimacao(page);
      const noFormulario = await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: '[role="dialog"]' });
      expect(noFormulario.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }
  });
});
