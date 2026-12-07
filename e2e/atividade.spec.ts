import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { consultar } from "./banco";
import { apertar } from "./entrar";
import { entrarComo, semAnimacao, semRolagemLateral } from "./responsivo";

// Atividade (US31, RF50, RN18, E73) pela tela: o ADM cria e exclui uma categoria em Configurações e depois
// filtra a Atividade por área, ação, pessoa e período, e abre o detalhe. O ADM Comunicação vê só as áreas
// dele; a Comunicação não entra. A Atividade é só inserção: o banco do e2e é recriado a cada rodada.

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "com" | "admCom" | "atd", PessoaDeTeste>;

const CATEGORIA = "Saúde e segurança atividade e2e";
const limparCategoria = () => consultar((sql) => sql`delete from categoria where nome = ${CATEGORIA} returning id`);
test.afterAll(limparCategoria);

const registros = (page: Page) => page.getByRole("region", { name: "Registros" });
const registro = (page: Page, texto: string | RegExp) => registros(page).getByRole("button", { name: texto });

async function criarEExcluirCategoria(page: Page) {
  await entrarComo(page, pessoas.adm, "/painel/configuracoes?aba=categorias");
  await page.getByRole("button", { name: "Nova categoria" }).click();
  const nova = page.getByRole("dialog", { name: "Nova categoria" });
  await nova.getByLabel("Nome *").fill(CATEGORIA);
  await nova.getByText("Notícias", { exact: true }).click();
  await nova.getByRole("button", { name: "Criar categoria" }).click();
  await expect(page.getByText(`Categoria ${CATEGORIA} criada`)).toBeVisible();

  await page.getByRole("button", { name: `Ações de ${CATEGORIA}` }).click();
  await page.getByRole("menuitem", { name: "Excluir" }).click();
  await page.getByRole("alertdialog", { name: `Excluir a categoria ${CATEGORIA}?` }).getByRole("button", { name: "Excluir categoria" }).click();
  await expect(page.getByText(`Categoria ${CATEGORIA} excluída`)).toBeVisible();
}

test("CA-US31.1 e CA-US31.2 · o ADM filtra por área, ação, pessoa e período e abre o detalhe, que não se edita", async ({ page }) => {
  await criarEExcluirCategoria(page);
  await page.getByRole("navigation", { name: "Menu do painel" }).getByRole("link", { name: "Atividade" }).click();
  await expect(page.getByRole("heading", { name: "Atividade", level: 1 })).toBeVisible();

  // Abre nos últimos 7 dias, com os dois registros.
  await expect(registro(page, `Mariana Souza criou a categoria “${CATEGORIA}”`)).toBeVisible();
  await expect(registro(page, `Mariana Souza excluiu a categoria “${CATEGORIA}”`)).toBeVisible();
  await expect(registros(page).getByRole("heading", { name: /^Hoje · / })).toBeVisible();

  // A ação fica travada até escolher a área.
  await expect(page.getByLabel("Ação", { exact: true })).toBeDisabled();
  await page.getByLabel("Área", { exact: true }).selectOption({ label: "Configurações" });
  await expect(page).toHaveURL(/area=configuracoes/);
  await page.getByLabel("Ação", { exact: true }).selectOption({ label: "Criou a categoria" });
  await expect(page).toHaveURL(/acao=categoria\.criar/);
  await page.getByLabel("Pessoa", { exact: true }).selectOption({ label: "Mariana Souza" });
  await expect(page).toHaveURL(/pessoa=/);
  await expect(registro(page, /criou a categoria/)).toHaveCount(1);
  await expect(registro(page, /excluiu a categoria/)).toHaveCount(0);

  // O detalhe pelo teclado: Enter abre, Esc fecha e o foco volta ao registro.
  const item = registro(page, `Mariana Souza criou a categoria “${CATEGORIA}”`);
  await item.focus();
  await page.keyboard.press("Enter");
  const detalhe = page.getByRole("dialog", { name: "Detalhes do registro" });
  await expect(detalhe).toContainText("Mariana Souza · Administrador geral");
  await expect(detalhe).toContainText("Configurações");
  await expect(detalhe).toContainText("Não editável");
  await expect(detalhe.getByRole("link", { name: "Abrir" })).toHaveAttribute("href", "/painel/configuracoes");
  // CA-US31.2: não existe opção de alterar nem excluir.
  await expect(detalhe.getByRole("button", { name: /editar|excluir|apagar/i })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(detalhe).toBeHidden();
  await expect(item).toBeFocused();

  // Outro período, sem registro: o vazio oferece limpar os filtros.
  await page.getByRole("link", { name: "Ano", exact: true }).click();
  await expect(page).toHaveURL(/periodo=ano/);
  await page.getByLabel("Ano", { exact: true }).selectOption("2000");
  await expect(page.getByText("Nenhum registro com estes filtros no período.")).toBeVisible();
  await page.getByRole("link", { name: "Limpar filtros" }).click();
  await expect(page.getByLabel("Área", { exact: true })).toHaveValue("");
  await expect(page.getByText("Nenhum registro neste período.")).toBeVisible();
});

test("CA-US31.1 · o motivo aparece no registro e no detalhe", async ({ page }) => {
  await consultar(
    (sql) => sql`insert into atividade (ator_tipo, ator_id, acao, area, alvo_tipo, alvo_id, alvo_rotulo, motivo)
      values ('pessoa', ${pessoas.com.id}, 'noticia.ocultar', 'conteudos', 'noticia', ${crypto.randomUUID()}, 'Projeto de esporte e integração', 'Evento adiado pela organização.')
      returning id`,
  );
  await entrarComo(page, pessoas.adm, "/painel/atividade");
  const item = registro(page, /Carlos Ribeiro ocultou a notícia “Projeto de esporte e integração”/);
  await expect(item).toContainText("Motivo: “Evento adiado pela organização.”");
  await item.click();
  await expect(page.getByRole("dialog", { name: "Detalhes do registro" })).toContainText("Evento adiado pela organização.");
});

test("E73 · o ADM Comunicação vê a Atividade sem os registros de equipe, acesso e atendimento", async ({ page }) => {
  await entrarComo(page, pessoas.admCom, "/painel/atividade");
  // A entrada dela no painel foi registrada (área acesso), mas não aparece para ela.
  const [entrada] = await consultar((sql) => sql`select id from atividade where acao = 'acesso.entrar' and ator_id = ${pessoas.admCom.id} limit 1`);
  expect(entrada).toBeTruthy();
  await expect(page.getByText("entrou no painel")).toHaveCount(0);

  const areas = await page.getByLabel("Área", { exact: true }).locator("option").allInnerTexts();
  expect(areas).toEqual(["Todas as áreas", "Conteúdos", "Comunicados", "Rádio Chofer", "Página inicial", "Benefícios", "Mídia", "Configurações"]);

  // A área digitada no endereço não abre nada.
  await page.goto("/painel/atividade?area=acesso");
  await expect(page.getByText("Nenhum registro com estes filtros no período.")).toBeVisible();

  // Exportar é só do ADM geral: sem o botão, e o servidor nega o pedido direto.
  await expect(page.getByRole("button", { name: "Exportar planilha" })).toHaveCount(0);
  const resposta = await page.request.post("/painel/atividade/exportar", {
    data: { busca: {}, periodo: { tipo: "ano", de: "2026-01-01", ate: "2026-12-31" } },
  });
  expect(resposta.status()).toBe(403);
});

test("E73 · o ADM exporta a planilha com os filtros da tela e a exportação entra na Atividade", async ({ page }) => {
  await entrarComo(page, pessoas.adm, "/painel/atividade");
  const baixou = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar planilha" }).click();
  const download = await baixou;
  expect(download.suggestedFilename()).toMatch(/^atividade-\d{4}-\d{2}-\d{2}-a-\d{4}-\d{2}-\d{2}\.xlsx$/);
  await expect(page.getByText("Planilha gerada")).toBeVisible();
  await expect(registro(page, "Mariana Souza exportou a Atividade").first()).toBeVisible();
});

test("E73 · o ADM abre os registros de uma pessoa atendida pelo cadastro dela; o Atendimento não tem o link", async ({ page }) => {
  const [pessoa] = await consultar(
    (sql) => sql<{ id: string }[]>`insert into pessoa_atendida (nome, nome_busca, celular, empresa, criado_por, atualizado_por)
      values ('Gilson Araújo Atividade', 'gilson araujo atividade', '77988881234', 'Viação', ${pessoas.adm.id}, ${pessoas.adm.id})
      returning id`,
  );
  try {
    await entrarComo(page, pessoas.adm, `/painel/agenda/pessoas/${pessoa!.id}`);
    await page.getByRole("link", { name: "Ver na Atividade os registros de Gilson Araújo Atividade" }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/painel/atividade" && url.searchParams.get("atendida") === pessoa!.id);
    await expect(page.getByText("Pessoa atendida:")).toContainText("Gilson Araújo Atividade");
    await page.getByRole("link", { name: "Tirar o filtro da pessoa atendida Gilson Araújo Atividade" }).click();
    await expect(page.getByText("Pessoa atendida:")).toHaveCount(0);

    await page.context().clearCookies();
    await entrarComo(page, pessoas.atd, `/painel/agenda/pessoas/${pessoa!.id}`);
    await expect(page.getByRole("heading", { name: "Gilson Araújo Atividade" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Ver na Atividade/ })).toHaveCount(0);
  } finally {
    await consultar((sql) => sql`delete from pessoa_atendida where id = ${pessoa!.id} returning id`);
  }
});

test("E73 · a Comunicação não tem o menu e o servidor nega (403)", async ({ page }) => {
  await entrarComo(page, pessoas.com, "/painel");
  await expect(page.getByRole("navigation", { name: "Menu do painel" }).getByRole("link", { name: "Atividade" })).toHaveCount(0);
  const resposta = await page.goto("/painel/atividade");
  expect(resposta?.status()).toBe(403);
});

const DIA_DOS_REGISTROS = "2026-01-15";

test.describe("Atividade no celular e no tablet", { tag: "@responsivo" }, () => {
  // Mais de uma página: o “Ver mais” aparece (dados próprios, porque os jobs de perfil só rodam @responsivo).
  // Num dia passado só deles: os outros specs do job gravam registros novos, que empurrariam estes para fora da 1ª página.
  test.beforeAll(async () => {
    await consultar(
      (sql) => sql`insert into atividade (quando, ator_tipo, ator_id, acao, area, alvo_tipo, alvo_id, alvo_rotulo)
        select (${DIA_DOS_REGISTROS} || ' 15:00+00')::timestamptz - n * interval '1 minute', 'pessoa', ${pessoas.adm.id}, 'midia.enviar', 'midia', 'midia', gen_random_uuid()::text, 'foto-atividade-' || n || '.jpg'
        from generate_series(1, 60) as n
        -- Uma vez por banco: vários perfis rodam no mesmo banco numa rodada local.
        where not exists (select 1 from atividade where alvo_rotulo like 'foto-atividade-%')
        returning id`,
    );
  });

  test("lista sem rolagem lateral, toques de 44 px, Ver mais e o detalhe na folha de baixo", async ({ page, hasTouch }) => {
    await entrarComo(page, pessoas.adm, `/painel/atividade?periodo=dia&ref=${DIA_DOS_REGISTROS}`, { toque: hasTouch });
    await expect(registro(page, /enviou o arquivo “foto-atividade-1\.jpg”/)).toBeVisible();
    await semRolagemLateral(page);
    if (hasTouch) {
      await semAnimacao(page);
      const pequenos = await page.evaluate(alvosDeToquePequenos, RESPONSIVO.alvoDeToque);
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }

    const antes = await registros(page).getByRole("listitem").count();
    expect(antes).toBe(50);
    await apertar(page.getByRole("button", { name: "Ver mais" }), hasTouch);
    await expect(page.getByText(/^Mais \d+ registros carregados\.$/)).toBeVisible();
    expect(await registros(page).getByRole("listitem").count()).toBeGreaterThan(antes);

    await apertar(registro(page, /enviou o arquivo “foto-atividade-1\.jpg”/), hasTouch);
    const detalhe = page.getByRole("dialog", { name: "Detalhes do registro" });
    await expect(detalhe).toContainText("foto-atividade-1.jpg");
    await semRolagemLateral(page);
    if (hasTouch) {
      const pequenos = await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: "[role=dialog]" });
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }
  });
});
