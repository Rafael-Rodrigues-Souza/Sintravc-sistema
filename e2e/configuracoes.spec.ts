import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { consultar } from "./banco";
import { apertar } from "./entrar";
import { idNovo, modal } from "./radio";
import { entrarComo, janelaEstreitaNoDesktop, semAnimacao, semRolagemLateral } from "./responsivo";

// Configurações (US30, RF53–RF55, E72) pela tela, como o Administrador faria: troca o WhatsApp e o
// telefone e o site usa os números novos; cria, edita, ordena e exclui categorias; vê as regras fixas. O banco só é
// usado para pôr uma categoria em uso e para conferir a Atividade.

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "com" | "admCom", PessoaDeTeste>;

// As categorias deste spec terminam em “ e2e”: só elas (e os episódios que as usam) são apagadas.
async function limparCategorias() {
  await consultar((sql) => sql`delete from episodio where tema_categoria_id in (select id from categoria where nome like '% e2e') returning id`);
  await consultar((sql) => sql`delete from categoria where nome like '% e2e' returning id`);
}
test.beforeEach(limparCategorias);
test.afterAll(limparCategorias);

const linha = (page: Page, nome: string) => page.getByTestId("linha-categoria").filter({ hasText: nome.toUpperCase() });
const nomesNaOrdem = async (page: Page) =>
  (await page.getByTestId("linha-categoria").locator("td:first-child").allInnerTexts()).map((t) => t.trim()).filter((t) => t.endsWith(" E2E"));

async function categoriaPeloNome(nome: string) {
  const [c] = await consultar((sql) => sql<{ id: string; cor: string; escopos: string[] }[]>`select id, cor, escopos::text[] as escopos from categoria where nome = ${nome}`);
  return c;
}

test("CA-US30.1 e CA-US05.1 · o ADM troca o WhatsApp e o telefone, e o Contato, o Filiar-se, o rodapé e o menu do celular usam os números novos", async ({ page }, testInfo) => {
  await entrarComo(page, pessoas.adm, "/painel/configuracoes");
  await expect(page.getByRole("heading", { level: 1, name: "Configurações" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Site", exact: true })).toHaveAttribute("aria-current", "page");
  const whatsapp = page.getByLabel("WhatsApp da recepção *");
  await expect(whatsapp).toHaveValue("(77) 3423-4959");

  // E-mail inválido: a mensagem fica no campo, com o foco nele (E23).
  const email = page.getByLabel("E-mail oficial *");
  const emailAntes = await email.inputValue();
  await email.fill("sem-arroba");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Use um e-mail válido, como nome@dominio.com.br.").first()).toBeVisible();
  await expect(email).toBeFocused();
  await email.fill(emailAntes);

  const telefone = page.getByLabel("Telefone *");
  await expect(telefone).toHaveValue("(77) 3423-4959");
  await whatsapp.fill("(77) 99999-0000");
  await telefone.fill("(77) 3421-0000");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Dados do site salvos. O site atualiza em até 1 minuto.")).toBeVisible();

  try {
    await page.goto("/contato");
    await expect(page.getByRole("link", { name: "Chamar no WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/5577999990000/);
    await expect(page.getByRole("banner").getByRole("link", { name: "Filiar-se pelo WhatsApp" }).first()).toHaveAttribute(
      "href",
      /^https:\/\/wa\.me\/5577999990000\?text=/,
    );
    // CA-US05.1: o telefone novo no Contato, no rodapé e no menu do celular.
    await expect(page.getByTestId("contato-telefone")).toHaveText("(77) 3421-0000");
    await expect(page.getByRole("contentinfo").getByTestId("rodape-telefone")).toHaveText("(77) 3421-0000");
    await janelaEstreitaNoDesktop(page, testInfo.project.name);
    await page.getByRole("button", { name: "Abrir menu" }).click();
    const menu = page.getByRole("dialog", { name: "Menu" });
    await expect(menu.getByTestId("menu-telefone")).toHaveText("(77) 3421-0000");
    await expect(menu.getByTestId("menu-telefone")).toHaveAttribute("href", "tel:+557734210000");
    const [ultima] = await consultar((sql) => sql<{ acao: string; ator_id: string; detalhe: { para: Record<string, unknown> } }[]>`
      select acao, ator_id, detalhe from atividade where alvo_id = 'site' order by id desc limit 1`);
    expect(ultima).toMatchObject({ acao: "config_site.editar", ator_id: pessoas.adm.id, detalhe: { para: { "contato.whatsappRecepcao": "5577999990000", "contato.telefone": "7734210000" } } });
  } finally {
    // Devolve pela tela: salvar limpa o cache da ConfigSite no servidor, e os outros specs leem o número do seed.
    await page.goto("/painel/configuracoes");
    await page.getByLabel("WhatsApp da recepção *").fill("(77) 3423-4959");
    await page.getByLabel("Telefone *").fill("(77) 3423-4959");
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page.getByText("Dados do site salvos. O site atualiza em até 1 minuto.")).toBeVisible();
  }
});

test("RF54 · o ADM Comunicação cria um tema do Rádio Chofer, edita, muda a ordem pelo teclado e exclui", async ({ page }) => {
  await entrarComo(page, pessoas.admCom, "/painel/configuracoes?aba=categorias");
  await expect(page.getByRole("link", { name: "Categorias" })).toHaveAttribute("aria-current", "page");

  // Nova categoria: sem lugar marcado, a mensagem aparece e nada é criado.
  await page.getByRole("button", { name: "Nova categoria" }).click();
  const m = page.getByRole("dialog", { name: "Nova categoria" });
  await m.getByLabel("Nome *").fill("Saúde no volante e2e");
  await m.getByRole("button", { name: "Criar categoria" }).click();
  await expect(m.getByText("Marque pelo menos um lugar onde a categoria aparece.")).toBeVisible();

  // Rádio Chofer pelo espaço do teclado; a cor pela seta (grupo de opções).
  await m.getByRole("checkbox", { name: /Rádio Chofer/ }).focus();
  await page.keyboard.press("Space");
  await expect(m.getByRole("checkbox", { name: /Rádio Chofer/ })).toBeChecked();
  await m.getByRole("radio", { name: "Azul" }).click();
  await page.keyboard.press("ArrowRight", { delay: 80 });
  await expect(m.getByRole("radio", { name: "Marinho" })).toBeChecked();
  await m.getByRole("button", { name: "Criar categoria" }).click();
  await expect(page.getByText("Categoria Saúde no volante e2e criada")).toBeVisible();
  await expect(linha(page, "Saúde no volante e2e")).toContainText("Rádio Chofer");
  expect(await categoriaPeloNome("Saúde no volante e2e")).toMatchObject({ cor: "marinho", escopos: ["radio"] });

  // A segunda entra no fim da lista.
  await page.getByRole("button", { name: "Nova categoria" }).click();
  await m.getByLabel("Nome *").fill("Segurança e2e");
  await m.getByText("Notícias", { exact: true }).click();
  await m.getByRole("button", { name: "Criar categoria" }).click();
  await expect(page.getByText("Categoria Segurança e2e criada")).toBeVisible();
  const seguranca = (await categoriaPeloNome("Segurança e2e"))!.id;
  await expect.poll(() => nomesNaOrdem(page)).toEqual(["SAÚDE NO VOLANTE E2E", "SEGURANÇA E2E"]);

  // Subir pelo teclado: Enter abre o menu ⋯, as setas escolhem.
  await linha(page, "Segurança e2e").getByRole("button", { name: "Ações de Segurança e2e" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Subir" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Segurança e2e subiu na ordem")).toBeVisible();
  await expect.poll(() => nomesNaOrdem(page)).toEqual(["SEGURANÇA E2E", "SAÚDE NO VOLANTE E2E"]);

  // Editar: nome repetido é recusado no campo; Esc fecha e devolve o foco ao botão ⋯.
  const acoes = linha(page, "Segurança e2e").getByRole("button", { name: "Ações de Segurança e2e" });
  await acoes.click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  const e = page.getByRole("dialog", { name: "Editar categoria" });
  await e.getByLabel("Nome *").fill("SAUDE NO VOLANTE E2E");
  await e.getByRole("button", { name: "Salvar categoria" }).click();
  await expect(e.getByText("Já existe uma categoria com esse nome.")).toBeVisible();
  await expect(e.getByLabel("Nome *")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(e).toBeHidden();
  await expect(acoes).toBeFocused();

  // Excluir a que não está em uso, com a confirmação.
  await acoes.click();
  await page.getByRole("menuitem", { name: "Excluir" }).click();
  const confirmacao = page.getByRole("alertdialog", { name: "Excluir a categoria Segurança e2e?" });
  await confirmacao.getByRole("button", { name: "Excluir categoria" }).click();
  await expect(page.getByText("Categoria Segurança e2e excluída")).toBeVisible();
  await expect(linha(page, "Segurança e2e")).toHaveCount(0);

  const acoesNaAtividade = await consultar((sql) => sql<{ acao: string }[]>`select acao from atividade where alvo_id = ${seguranca} order by id`);
  expect(acoesNaAtividade.map((a) => a.acao)).toEqual(["categoria.criar", "categoria.mover", "categoria.excluir"]);

  // E15: o tema novo destrava o seletor “Tema” do modal “Adicionar episódio”.
  await page.goto("/painel/radio");
  await page.getByRole("button", { name: "Adicionar episódio" }).first().click();
  await expect(modal(page).getByLabel("Tema")).toBeEnabled();
  await expect(modal(page).getByLabel("Tema").getByRole("option", { name: "Saúde no volante e2e" })).toHaveCount(1);
});

test("E72 · categoria em uso não é excluída, e a confirmação diz onde está o uso", async ({ page }) => {
  await entrarComo(page, pessoas.adm, "/painel/configuracoes?aba=categorias");
  await page.getByRole("button", { name: "Nova categoria" }).click();
  const m = page.getByRole("dialog", { name: "Nova categoria" });
  await m.getByLabel("Nome *").fill("Cidadania e2e");
  await m.getByText("Rádio Chofer", { exact: true }).click();
  await m.getByRole("button", { name: "Criar categoria" }).click();
  await expect(page.getByText("Categoria Cidadania e2e criada")).toBeVisible();

  const { id } = (await categoriaPeloNome("Cidadania e2e"))!;
  await consultar((sql) => sql`
    insert into episodio (numero, youtube_id, titulo, tema_categoria_id, criado_por, atualizado_por)
    values (${900_000 + Math.floor(Math.random() * 99_999)}, ${idNovo()}, 'Episódio e2e', ${id}, ${pessoas.adm.id}, ${pessoas.adm.id}) returning id`);
  await page.reload();
  await expect(linha(page, "Cidadania e2e")).toContainText("1 item");

  await linha(page, "Cidadania e2e").getByRole("button", { name: "Ações de Cidadania e2e" }).click();
  await page.getByRole("menuitem", { name: "Excluir" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Excluir categoria" }).click();
  const recusa = page.getByRole("alertdialog", { name: "Não dá para excluir" });
  await expect(recusa).toContainText("A categoria está em uso em 1 episódio do Rádio Chofer (rascunho).");
  await recusa.getByRole("button", { name: "Fechar" }).click();
  await expect(linha(page, "Cidadania e2e")).toHaveCount(1);
});

test("CA-US30.2 · Regras de segurança: só leitura, sem interruptores", async ({ page }) => {
  await entrarComo(page, pessoas.adm, "/painel/configuracoes");
  await page.getByRole("link", { name: "Regras de segurança" }).click();
  await expect(page.getByRole("heading", { name: "Regras fixas do sistema" })).toBeVisible();
  for (const regra of ["Verificação em duas etapas", "Justificativa ao ocultar conteúdo", "Confirmar documentos oficiais", "Bloqueio por tentativas"]) {
    await expect(page.getByText(regra, { exact: true })).toBeVisible();
  }
  await expect(page.getByText("Depois de 5 tentativas erradas de entrar, a conta fica bloqueada por 15 minutos")).toBeVisible();
  await expect(page.getByRole("switch")).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
});

test.describe("Configurações no celular", { tag: "@responsivo" }, () => {
  test("as três abas cabem, sem rolagem lateral e com alvos de toque; Nova categoria abre na folha de baixo", async ({ page, hasTouch }) => {
    for (const aba of ["", "?aba=categorias", "?aba=regras"]) {
      await entrarComo(page, pessoas.adm, `/painel/configuracoes${aba}`, { toque: hasTouch });
      await expect(page.getByRole("heading", { level: 1, name: "Configurações" })).toBeVisible();
      await semRolagemLateral(page);
      if (hasTouch) {
        await semAnimacao(page);
        const pequenos = await page.evaluate(alvosDeToquePequenos, RESPONSIVO.alvoDeToque);
        expect(pequenos.map((p) => `${aba} ${p.alvo} · ${p.tamanho}`)).toEqual([]);
      }
    }

    await apertar(page.getByRole("link", { name: "Categorias" }), hasTouch);
    await apertar(page.getByRole("button", { name: "Nova categoria" }), hasTouch);
    const m = page.getByRole("dialog", { name: "Nova categoria" });
    await expect(m.getByRole("heading", { name: "Nova categoria" })).toBeVisible();
    await m.getByLabel("Nome *").fill("Toque e2e");
    await apertar(m.getByText("Benefícios", { exact: true }), hasTouch);
    await semRolagemLateral(page);
    if (hasTouch) {
      await semAnimacao(page);
      const noFormulario = await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: '[role="dialog"]' });
      expect(noFormulario.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }
    await apertar(m.getByRole("button", { name: "Criar categoria" }), hasTouch);
    await expect(page.getByText("Categoria Toque e2e criada")).toBeVisible();
    await expect(page.getByTestId("cartao-categoria").filter({ hasText: "TOQUE E2E" })).toContainText("Benefícios · sem uso");
  });
});
