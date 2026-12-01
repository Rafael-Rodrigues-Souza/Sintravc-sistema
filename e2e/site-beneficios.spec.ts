import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { RESPONSIVO } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { apertar } from "./entrar";
import { adicionarChamadaPelaTela, esperarSalvo, limparHome } from "./pagina-inicial";
import { CATEGORIA, diaDaqui, diaNaTela, limparBeneficios, OUTRA_CATEGORIA, parceiroNoBanco, prepararBeneficios } from "./parceiros";
import { consultar } from "./radio";
import { entrarComo, semAnimacao, semRolagemLateral } from "./responsivo";
import { limparServicos, MARCA_SITE, servicoNoBanco } from "./servicos";

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "com" | "atd", PessoaDeTeste>;

// Sindicato › Benefícios no site (US07, CA-US07.1, CA-US07.2, RN40, RN57, E64), como o visitante
// usaria: lê a carteirinha, escolhe a categoria no seletor, abre as perguntas pelo teclado e cai no
// cartão pela âncora. Os parceiros entram direto no banco; o cadastro pela tela é o parceiros.spec.

test.beforeEach(async () => {
  await prepararBeneficios();
  await limparServicos(MARCA_SITE);
});
test.afterAll(async () => {
  await limparBeneficios();
  await limparServicos(MARCA_SITE);
});

// Os serviços deste spec terminam em “ (site e2e)” (MARCA_SITE): só eles são apagados, e as listas
// conferidas são só as deles.
const s = (nome: string) => `${nome}${MARCA_SITE}`;

test("CA-US07.1 · cada parceiro no site mostra logo, desconto e regras de uso; só os que estão no ar", async ({ page }) => {
  const noAr = await parceiroNoBanco({ nome: "Farmácia do Site", desconto: 25, validoAte: diaDaqui(60), comoUsar: "Apresente o passe físico no caixa." });
  await parceiroNoBanco({ nome: "Agendado Futuro", estado: "agendado", comecaEm: diaDaqui(3) });
  await parceiroNoBanco({ nome: "Rascunho Escondido", estado: "rascunho" });
  await parceiroNoBanco({ nome: "Vencido Ontem", validoAte: diaDaqui(-1) });

  await page.goto("/sindicato/beneficios");
  await expect(page.getByRole("heading", { level: 1, name: "Benefícios do associado" })).toBeVisible();
  // A aba Benefícios é a atual.
  await expect(page.getByRole("navigation", { name: "Sindicato" }).getByRole("link", { name: "Benefícios" })).toHaveAttribute("aria-current", "page");

  const lista = page.getByTestId("parceiros-do-site");
  await expect(lista.getByRole("heading", { level: 3 })).toHaveText(["Farmácia do Site"]);
  const cartao = page.locator(`#parceiro-${noAr}`);
  await expect(cartao.getByRole("img", { name: "Logo de Farmácia do Site" })).toBeAttached();
  await expect(cartao).toContainText("25% de desconto");
  await expect(cartao).toContainText(`${CATEGORIA} · Associado`);
  await expect(cartao).toContainText("Como usar");
  await expect(cartao).toContainText("Apresente o passe físico no caixa.");
  // A data de validade fica só no painel (E64).
  await expect(page.getByTestId("parceiros-do-site")).not.toContainText("Válido até");
  await expect(cartao).not.toContainText(diaNaTela(diaDaqui(60)));
  // O vencido sai pelo relógio, mesmo com o estado ainda Publicado (a T06 não rodou).
  await expect(page.getByText("Vencido Ontem")).toHaveCount(0);
  await expect(page.getByText("Agendado Futuro")).toHaveCount(0);
});

test("serviços do sindicato vêm do cadastro (E66): por nome, com local e horários; o indisponível fica com o selo; o fora do site some", async ({ page }) => {
  const exames = await servicoNoBanco({
    nome: s("Marcação de exames"),
    icone: "Stethoscope",
    indisponivel: true,
    descricao: "[Conteúdo a definir pelo sindicato]",
  });
  const juridico = await servicoNoBanco({
    nome: s("Assessoria jurídica"),
    local: "Sede do sindicato, sala 2",
    horarios: [1, 2, 3, 4, 5].flatMap((dia) => [
      { dia, inicio: "08:00", fim: "12:00" },
      { dia, inicio: "14:00", fim: "17:00" },
    ]),
  });
  await servicoNoBanco({ nome: s("Salão Fora do Site"), abertoNoSite: false });

  await page.goto("/sindicato/beneficios");
  const servicos = page.getByRole("region", { name: "Benefícios do SINTRAVC" });
  await expect(servicos.getByRole("heading", { level: 3 }).filter({ hasText: MARCA_SITE })).toHaveText([s("Assessoria jurídica"), s("Marcação de exames")]);
  await expect(page.getByText(s("Salão Fora do Site"))).toHaveCount(0);

  const cartaoJuridico = page.locator(`#servico-${juridico}`);
  await expect(cartaoJuridico.getByRole("definition")).toHaveText(["Sede do sindicato, sala 2", "Seg a sex · 8h às 12h e 14h às 17h"]);
  await expect(cartaoJuridico).not.toContainText("Como usar");
  await expect(cartaoJuridico).not.toContainText("Indisponível");

  // O selo do indisponível: texto normal (sem caixa alta) e numa linha só (E64).
  const cartaoExames = page.locator(`#servico-${exames}`);
  const selo = cartaoExames.getByText("Indisponível", { exact: true });
  await expect(selo).toBeVisible();
  await expect(selo).toHaveCSS("text-transform", "none");
  await expect(selo).toHaveCSS("white-space", "nowrap");
  await expect(cartaoExames.locator("[data-marcador]")).toHaveText("[Conteúdo a definir pelo sindicato]");
});

test("sem nenhum serviço no site, a seção de serviços some", async ({ page }) => {
  // A seção depende de todos os serviços do banco: com outro spec mantendo um serviço no site neste
  // momento (só se o CI rodar em paralelo), não dá para conferir e o teste é pulado.
  const [linha] = await consultar((sql) => sql<{ total: number }[]>`select count(*)::int as total from servico where aberto_no_site`);
  const total = linha?.total ?? 0;
  test.skip(total > 0, "outro spec mantém um serviço no site agora");
  await servicoNoBanco({ nome: s("Só Para a Equipe"), abertoNoSite: false });
  await page.goto("/sindicato/beneficios");
  await expect(page.getByRole("heading", { level: 1, name: "Benefícios do associado" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Benefícios do SINTRAVC" })).toHaveCount(0);
  await expect(page.getByText(s("Só Para a Equipe"))).toHaveCount(0);
});

test("CA-US07.2 · a carteirinha é só ilustrativa: o passe físico é o documento válido", async ({ page }) => {
  await page.goto("/sindicato/beneficios");
  const carteirinha = page.getByTestId("carteirinha");
  await expect(carteirinha.getByText("Imagem ilustrativa. O documento válido continua sendo o passe físico.")).toBeVisible();
  // O cartão desenhado é decorativo: o leitor de tela lê só a legenda.
  await expect(carteirinha.getByRole("img")).toHaveCount(0);
});

test("filtro por categoria no seletor, e “Ver todas” na categoria sem parceiro", async ({ page }) => {
  await parceiroNoBanco({ nome: "Clínica Um" });
  await parceiroNoBanco({ nome: "Escola Dois", categoria: OUTRA_CATEGORIA });
  await page.goto("/sindicato/beneficios");

  const seletor = page.getByRole("combobox", { name: "Categoria" });
  await expect(seletor.locator("option")).toHaveText(["Todas as categorias (2)", `${CATEGORIA} (1)`, `${OUTRA_CATEGORIA} (1)`]);
  await seletor.selectOption({ label: `${OUTRA_CATEGORIA} (1)` });
  await expect(page).toHaveURL(/categoria=educacao-e2e/);
  await expect(page.getByTestId("parceiros-do-site").getByRole("heading", { level: 3 })).toHaveText(["Escola Dois"]);

  await page.goto("/sindicato/beneficios?categoria=nao-existe");
  await expect(page.getByText("Nenhum parceiro nesta categoria.")).toBeVisible();
  await page.getByRole("link", { name: "Ver todas as categorias" }).click();
  await expect(page.getByTestId("parceiros-do-site").getByRole("heading", { level: 3 })).toHaveText(["Clínica Um", "Escola Dois"]);
});

test("perguntas frequentes pelo teclado e o cartão de destino pela âncora", async ({ page }) => {
  const id = await parceiroNoBanco({ nome: "Ótica da Âncora" });
  await page.goto("/sindicato/beneficios");

  const segunda = page.locator("summary", { hasText: "Dependentes também têm direito?" });
  const detalhe = page.locator("details", { has: segunda });
  await expect(page.locator("details").first()).toHaveAttribute("open", "");
  await expect(detalhe).not.toHaveAttribute("open", "");
  await segunda.focus();
  await page.keyboard.press("Enter");
  await expect(detalhe).toHaveAttribute("open", "");
  await page.keyboard.press("Space");
  await expect(detalhe).not.toHaveAttribute("open", "");

  // “Tirar dúvidas” no topo leva às perguntas.
  await page.getByRole("link", { name: "Tirar dúvidas" }).click();
  await expect(page).toHaveURL(/#duvidas$/);

  // A Chamada da Home aponta para o cartão: ele fica destacado.
  await page.goto(`/sindicato/beneficios#parceiro-${id}`);
  const cartao = page.locator(`#parceiro-${id}`);
  await expect(cartao).toBeInViewport();
  expect(await cartao.evaluate((el) => el.matches(":target"))).toBe(true);
});

test("Chamada da Home para um parceiro (E64): o botão leva ao cartão; se o parceiro sair do site, leva à página", async ({ page }) => {
  await limparHome();
  try {
    const id = await parceiroNoBanco({ nome: "Farmácia da Chamada", desconto: 15 });
    await parceiroNoBanco({ nome: "Rascunho Fora da Lista", estado: "rascunho" });
    const frase = `Chamada parceiro ${Date.now()}`;
    await entrarComo(page, pessoas.com, "/painel/pagina-inicial");

    // Só os parceiros no site aparecem no seletor; o texto do botão vira o padrão do destino.
    await page.getByRole("button", { name: "Adicionar destaque" }).click();
    const janela = page.getByRole("dialog", { name: "Adicionar destaque" });
    await janela.getByText("Chamada", { exact: true }).click();
    await janela.getByText("Um parceiro", { exact: true }).click();
    await expect(janela.getByLabel("Texto do botão")).toHaveValue("Ver parceiro");
    await expect(janela.getByLabel("Parceiro", { exact: true }).locator("option")).toHaveText(["Escolha o parceiro", "Farmácia da Chamada"]);
    await janela.getByRole("button", { name: "Cancelar" }).click();

    await adicionarChamadaPelaTela(page, { frase, apoio: "Desconto para associados.", alt: "Ilustração de teste", destino: "Um parceiro", alvo: "Farmácia da Chamada" });
    await expect(page.getByText("Chamada · Parceiro")).toBeVisible();
    await esperarSalvo(page);
    await page.getByRole("button", { name: "Publicar alterações" }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Publicar agora" }).click();
    await expect(page.getByText("Alterações publicadas.", { exact: false })).toBeVisible();

    await page.goto("/");
    await page.getByTestId("carrossel-home").getByRole("button", { name: "Próximo destaque" }).click();
    const slide = page.locator("[data-testid=slide-home][data-ativo]");
    await expect(slide.getByRole("heading", { level: 2 })).toHaveText(frase);
    const botao = slide.getByRole("link", { name: "Ver parceiro" });
    await expect(botao).toHaveAttribute("href", `/sindicato/beneficios#parceiro-${id}`);
    await botao.click();
    await expect(page).toHaveURL(new RegExp(`/sindicato/beneficios#parceiro-${id}$`));
    await expect(page.locator(`#parceiro-${id}`)).toBeInViewport();

    // O parceiro sai do site (arquivado): o slide continua e o botão leva à página inteira.
    await consultar((sql) => sql`update parceiro set estado = 'arquivado' where id = ${id} returning id`);
    await page.goto("/");
    await page.getByTestId("carrossel-home").getByRole("button", { name: "Próximo destaque" }).click();
    await expect(page.locator("[data-testid=slide-home][data-ativo]").getByRole("link", { name: "Ver parceiro" })).toHaveAttribute("href", "/sindicato/beneficios");
  } finally {
    await limparHome();
  }
});

test("Chamada da Home para um serviço (E66): o botão abre o cartão, mesmo indisponível; fora do site, leva à página", async ({ page }) => {
  await limparHome();
  try {
    const id = await servicoNoBanco({ nome: s("Marcação de exames"), icone: "Stethoscope", indisponivel: true });
    await servicoNoBanco({ nome: s("Serviço Fora da Lista"), abertoNoSite: false });
    const frase = `Chamada serviço ${Date.now()}`;
    await entrarComo(page, pessoas.com, "/painel/pagina-inicial");

    // Só os serviços no site aparecem no seletor (o indisponível também).
    await page.getByRole("button", { name: "Adicionar destaque" }).click();
    const janela = page.getByRole("dialog", { name: "Adicionar destaque" });
    await janela.getByText("Chamada", { exact: true }).click();
    await janela.getByText("Um serviço do sindicato", { exact: true }).click();
    const opcoes = janela.getByLabel("Serviço do sindicato", { exact: true }).locator("option");
    await expect(opcoes.filter({ hasText: s("Marcação de exames") })).toHaveCount(1);
    await expect(opcoes.filter({ hasText: s("Serviço Fora da Lista") })).toHaveCount(0);
    await janela.getByRole("button", { name: "Cancelar" }).click();

    await adicionarChamadaPelaTela(page, { frase, apoio: "Veja os serviços.", alt: "Ilustração de teste", destino: "Um serviço do sindicato", alvo: s("Marcação de exames") });
    await esperarSalvo(page);
    await page.getByRole("button", { name: "Publicar alterações" }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Publicar agora" }).click();
    await expect(page.getByText("Alterações publicadas.", { exact: false })).toBeVisible();

    await page.goto("/");
    await page.getByTestId("carrossel-home").getByRole("button", { name: "Próximo destaque" }).click();
    const slide = page.locator("[data-testid=slide-home][data-ativo]");
    await expect(slide.getByRole("heading", { level: 2 })).toHaveText(frase);
    const botao = slide.getByRole("link", { name: "Ver benefício" });
    await expect(botao).toHaveAttribute("href", `/sindicato/beneficios#servico-${id}`);
    await botao.click();
    await expect(page).toHaveURL(new RegExp(`/sindicato/beneficios#servico-${id}$`));
    const cartao = page.locator(`#servico-${id}`);
    await expect(cartao).toBeInViewport();
    await expect(cartao).toContainText("Indisponível");
    // Aberto direto pelo endereço (link copiado), o cartão ganha o contorno do destino.
    await page.goto(`/sindicato/beneficios#servico-${id}`);
    expect(await page.locator(`#servico-${id}`).evaluate((el) => el.matches(":target"))).toBe(true);

    // O serviço sai do site: o slide continua e o botão leva à página inteira.
    await consultar((sql) => sql`update servico set aberto_no_site = false where id = ${id} returning id`);
    await page.goto("/");
    await page.getByTestId("carrossel-home").getByRole("button", { name: "Próximo destaque" }).click();
    await expect(page.locator("[data-testid=slide-home][data-ativo]").getByRole("link", { name: "Ver benefício" })).toHaveAttribute("href", "/sindicato/beneficios");
  } finally {
    await limparHome();
  }
});

test("sem parceiro no site: o vazio com ícone e frase, sem o seletor", async ({ page }) => {
  await page.goto("/sindicato/beneficios");
  await expect(page.getByText("Nenhum parceiro no momento")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Categoria" })).toHaveCount(0);
});

test.describe("Benefícios no site, no celular", { tag: "@responsivo" }, () => {
  test("sem rolagem lateral, seletor e perguntas pelo toque, alvos de toque", async ({ page, hasTouch }) => {
    await parceiroNoBanco({ nome: "Parceiro com um nome bem comprido para o celular", validoAte: diaDaqui(90) });
    await parceiroNoBanco({ nome: "Escola do Celular", categoria: OUTRA_CATEGORIA });
    await servicoNoBanco({
      nome: s("Serviço com um nome bem comprido para caber no celular"),
      indisponivel: true,
      local: "Sede do sindicato, sala de atendimento do segundo andar",
      horarios: [{ dia: 1, inicio: "08:00", fim: "12:00" }, { dia: 3, inicio: "13:45", fim: "17:00" }],
    });
    await page.goto("/sindicato/beneficios");
    await expect(page.getByTestId("servicos-do-site")).toContainText("Indisponível");
    await expect(page.getByTestId("carteirinha")).toBeVisible();
    await semRolagemLateral(page);

    await page.getByRole("combobox", { name: "Categoria" }).selectOption({ label: `${OUTRA_CATEGORIA} (1)` });
    await expect(page.getByTestId("parceiros-do-site").getByRole("heading", { level: 3 })).toHaveText(["Escola do Celular"]);

    const pergunta = page.locator("summary", { hasText: "Preciso pagar algo a mais?" });
    await apertar(pergunta, hasTouch);
    await expect(page.locator("details", { has: pergunta })).toHaveAttribute("open", "");
    await semRolagemLateral(page);

    if (hasTouch) {
      await semAnimacao(page);
      const pequenos = await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: "main" });
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }
  });
});
