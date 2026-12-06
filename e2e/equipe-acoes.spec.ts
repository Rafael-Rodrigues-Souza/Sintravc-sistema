import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { codigoTotp } from "../src/lib/acesso/totp";
import { RESPONSIVO, URL_MAILPIT } from "../playwright.config";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { consultar } from "./banco";
import { apertar, entrarNoPainel } from "./entrar";
import { entrarComo, semAnimacao } from "./responsivo";

// Ações da pessoa em Equipe e perfis (issue #21; RF76, US43, E41), pela tela, como o ADM usaria.
// Cada fluxo usa uma pessoa própria (scripts/e2e-pessoas.ts); o banco só confere o resultado.

type Chave = "adm" | "redefinir" | "desativar" | "editar" | "link";
const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<Chave, PessoaDeTeste>;

const linhaDe = (page: Page, nome: string) => page.getByRole("row").filter({ hasText: nome });

/** Abre o ⋯ da pessoa e escolhe o item. Antes de a página hidratar, o ⋯ não abre: tenta de novo. */
async function escolher(page: Page, nome: string, item: string, toque = false) {
  const opcao = page.getByRole("menuitem", { name: new RegExp(`^${item}`) });
  await expect(async () => {
    if (!(await opcao.isVisible())) await apertar(page.getByRole("button", { name: `Ações de ${nome}` }), toque);
    await expect(opcao).toBeVisible({ timeout: 2_000 });
  }).toPass();
  await apertar(opcao, toque);
}

/** O último e-mail com este assunto para o endereço, no Mailpit. */
async function emailPara(para: string, assunto: string): Promise<string> {
  let texto: string | undefined;
  await expect
    .poll(
      async () => {
        const busca = await fetch(`${URL_MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${para}" subject:"${assunto}"`)}`);
        const { messages } = (await busca.json()) as { messages: { ID: string }[] };
        if (!messages[0]) return undefined;
        texto = ((await (await fetch(`${URL_MAILPIT}/api/v1/message/${messages[0].ID}`)).json()) as { Text: string }).Text;
        return texto;
      },
      { message: `e-mail "${assunto}" para ${para}`, timeout: 15_000 },
    )
    .toBeDefined();
  return texto!;
}

async function acoesNaAtividade(pessoaId: string) {
  const linhas = await consultar(
    (sql) => sql<{ acao: string; motivo: string | null }[]>`select acao, motivo from atividade where alvo_id = ${pessoaId} order by id`,
  );
  return linhas;
}

test.describe("Equipe e perfis · ações da pessoa (RF76, E41)", () => {
  test("CA-US43.1 e 43.2 · redefinir duas etapas: sem motivo não confirma; a pessoa ativa de novo no próximo login", async ({ page, browser }) => {
    const caio = pessoas.redefinir;
    await entrarComo(page, pessoas.adm, "/painel/equipe");

    await escolher(page, caio.nome, "Redefinir duas etapas");
    const modal = page.getByRole("dialog", { name: "Redefinir duas etapas?" });
    await expect(modal.getByText("Confirme que é mesmo Caio")).toBeVisible();
    await modal.getByRole("button", { name: "Redefinir verificação" }).click();
    const motivo = modal.getByLabel("Motivo (obrigatório)");
    await expect(motivo).toHaveAttribute("aria-invalid", "true");
    await expect(modal.getByText("Escreva o motivo para redefinir.")).toBeVisible();

    await motivo.fill("Perdeu o celular e os códigos");
    await modal.getByRole("button", { name: "Redefinir verificação" }).click();
    await expect(page.getByText(/Duas etapas de Caio Redefinir redefinidas/)).toBeVisible();
    await expect(modal).toBeHidden();
    await expect(page.getByRole("button", { name: `Ações de ${caio.nome}` })).toBeFocused();
    expect((await acoesNaAtividade(caio.id)).at(-1)).toEqual({ acao: "equipe.redefinir_duas_etapas", motivo: "Perdeu o celular e os códigos" });
    expect(await emailPara(caio.email, "A verificação em duas etapas da sua conta foi redefinida")).toContain("Perdeu o celular e os códigos");

    // Caio entra com e-mail e senha e ativa as duas etapas de novo.
    const contexto = await browser.newContext();
    const tela = await contexto.newPage();
    await tela.goto("/painel/entrar");
    await tela.getByLabel("E-mail de trabalho").fill(caio.email);
    await tela.getByLabel("Senha").fill(caio.senha);
    await tela.getByRole("button", { name: "Continuar" }).click();
    await expect(tela.getByRole("heading", { name: "Ative as duas etapas" })).toBeVisible();
    // Sem concluir, o painel não abre.
    await tela.goto("/painel");
    await expect(tela).toHaveURL(/\/painel\/entrar\/duas-etapas$/);
    const chave = (await tela.getByTestId("chave-totp").innerText()).replace(/\s/g, "");
    expect(chave).not.toBe(caio.segredoTotp);
    await tela.getByLabel("Número 1 de 6").fill(await codigoTotp(chave));
    await tela.getByRole("button", { name: "Ativar e continuar" }).click();
    await expect(tela.getByRole("list", { name: "Códigos de recuperação" }).getByRole("listitem")).toHaveCount(8);
    await tela.getByLabel("Guardei os códigos em um lugar seguro").check();
    await tela.getByRole("button", { name: "Entrar no painel" }).click();
    await expect(tela.getByRole("navigation", { name: "Menu do painel" })).toBeVisible();
    await contexto.close();
  });

  test("desativar encerra a sessão aberta; reativar volta com a senha e o código de antes", async ({ page, browser }) => {
    const davi = pessoas.desativar;
    // Davi está com o painel aberto em outro computador.
    const contexto = await browser.newContext();
    const tela = await contexto.newPage();
    await tela.goto("/painel/entrar");
    await entrarNoPainel(tela, davi);

    await entrarComo(page, pessoas.adm, "/painel/equipe");
    await escolher(page, davi.nome, "Desativar acesso");
    const modal = page.getByRole("dialog", { name: "Desativar o acesso de Davi?" });
    await modal.getByLabel("Motivo (obrigatório)").fill("Saiu da equipe de comunicação");
    await modal.getByRole("button", { name: "Desativar acesso" }).click();
    await expect(page.getByText("Acesso de Davi Desativar desativado.")).toBeVisible();
    await expect(linhaDe(page, davi.nome).getByText("Desativada", { exact: true })).toBeVisible();

    // Na próxima navegação, Davi cai no login.
    await tela.goto("/painel/conteudos");
    await expect(tela).toHaveURL(/\/painel\/entrar/);

    await escolher(page, davi.nome, "Reativar acesso");
    const confirmar = page.getByRole("alertdialog", { name: "Reativar o acesso de Davi?" });
    await confirmar.getByRole("button", { name: "Reativar acesso" }).click();
    await expect(page.getByText("Acesso de Davi Desativar reativado.")).toBeVisible();
    await expect(linhaDe(page, davi.nome).getByText("Ativa", { exact: true })).toBeVisible();
    expect((await acoesNaAtividade(davi.id)).map((a) => a.acao).slice(-2)).toEqual(["equipe.desativar", "equipe.reativar"]);

    await tela.goto("/painel/entrar");
    await entrarNoPainel(tela, davi);
    await expect(tela.getByRole("navigation", { name: "Menu do painel" })).toBeVisible();
    await contexto.close();
  });

  test("editar acesso pelo teclado: o perfil muda na lista e o e-mail não muda", async ({ page }) => {
    const elisa = pessoas.editar;
    await entrarComo(page, pessoas.adm, "/painel/equipe");

    const gatilho = page.getByRole("button", { name: `Ações de ${elisa.nome}` });
    const item = page.getByRole("menuitem", { name: /^Editar acesso/ });
    await expect(async () => {
      await gatilho.focus();
      await page.keyboard.press("Enter");
      await expect(item).toBeFocused({ timeout: 2_000 });
    }).toPass();
    await page.keyboard.press("Enter");

    const modal = page.getByRole("dialog", { name: "Editar acesso" });
    await expect(modal.getByLabel("E-mail de trabalho")).toHaveAttribute("readonly", "");
    await modal.getByRole("radio", { name: /^Atendimento/ }).focus();
    // Atendimento → Comunicação pela seta (o Radix pede um intervalo entre as teclas).
    await page.keyboard.press("ArrowUp", { delay: 80 });
    await expect(modal.getByRole("radio", { name: /^Comunicação/ })).toBeChecked();
    await modal.getByLabel("Nome *").fill("Elisa Editar Souza");
    await modal.getByRole("button", { name: "Salvar alterações" }).click();

    await expect(page.getByText("Acesso de Elisa Editar atualizado.")).toBeVisible();
    const linha = linhaDe(page, "Elisa Editar Souza");
    await expect(linha.getByText("Comunicação", { exact: true })).toBeVisible();
    await expect(linha.getByText(elisa.email)).toBeVisible();
    expect((await acoesNaAtividade(elisa.id)).at(-1)?.acao).toBe("equipe.editar");
  });

  test("CA-US43.4 · reenviar o convite troca o link; cancelar tira a pessoa da lista", async ({ page }) => {
    const email = `paulo.convite.${Date.now()}@sintravc.local`;
    await entrarComo(page, pessoas.adm, "/painel/equipe");
    await page.getByRole("button", { name: "Convidar pessoa" }).click();
    const convite = page.getByRole("dialog", { name: "Convidar pessoa" });
    await convite.getByLabel("Nome *").fill("Paulo Convite");
    await convite.getByLabel("E-mail de trabalho *").fill(email);
    await convite.getByText("Comunicação", { exact: true }).click();
    await convite.getByRole("button", { name: "Enviar convite" }).click();
    await expect(page.getByText(`Convite enviado para ${email}.`)).toBeVisible();

    const [{ id } = { id: "" }] = await consultar((sql) => sql<{ id: string }[]>`select id from pessoa_equipe where email = ${email}`);
    // O convite venceu.
    await consultar((sql) => sql`update convite set expira_em = now() - interval '1 hour' where pessoa_id = ${id} returning id`);

    await escolher(page, "Paulo Convite", "Reenviar convite");
    await page.getByRole("alertdialog", { name: "Reenviar o convite de Paulo?" }).getByRole("button", { name: "Reenviar convite" }).click();
    await expect(page.getByText(`Convite reenviado para ${email}.`)).toBeVisible();
    const convites = await consultar(
      // Vale pelo Parametro convite.validade_horas, com 1 h de folga.
      (sql) => sql<{ valido: boolean }[]>`
        select c.expira_em > now() + ((p.valor #>> '{}')::int - 1) * interval '1 hour' as valido
        from convite c, parametro p
        where c.pessoa_id = ${id} and p.chave = 'convite.validade_horas'
        order by c.criado_em`,
    );
    expect(convites.map((c) => c.valido)).toEqual([false, true]);

    await escolher(page, "Paulo Convite", "Cancelar convite");
    await page.getByRole("alertdialog", { name: "Cancelar o convite de Paulo?" }).getByRole("button", { name: "Cancelar convite" }).click();
    await expect(page.getByText("Convite de Paulo Convite cancelado.")).toBeVisible();
    await expect(linhaDe(page, "Paulo Convite")).toHaveCount(0);
  });

  test("enviar link para nova senha: o e-mail chega", async ({ page }) => {
    const lia = pessoas.link;
    await entrarComo(page, pessoas.adm, "/painel/equipe");
    await escolher(page, lia.nome, "Enviar link para nova senha");
    await expect(page.getByText(`Link para nova senha enviado para ${lia.email}.`)).toBeVisible();
    expect(await emailPara(lia.email, "Redefinir sua senha do painel")).toMatch(/\/painel\/nova-senha\//);
  });

  test("a sua linha não tem menu, e o cartão Comunicação × Administrador geral aparece", async ({ page }) => {
    await entrarComo(page, pessoas.adm, "/painel/equipe");
    await expect(linhaDe(page, pessoas.adm.nome).getByRole("button", { name: /^Ações de/ })).toHaveCount(0);
    const cartao = page.getByRole("region", { name: "Comunicação × Administrador geral" });
    await expect(cartao.getByText("Criar, editar e publicar notícias")).toBeVisible();
    await expect(cartao.getByText("Equipe, perfis e segurança")).toBeVisible();
  });
});

test.describe("Equipe e perfis no celular e no tablet @responsivo", () => {
  test("o ⋯ e os itens do menu abrem com toque, e o Editar acesso cabe na tela", async ({ page }, testInfo) => {
    const toque = testInfo.project.use.hasTouch === true;
    await entrarComo(page, pessoas.adm, "/painel/equipe", { toque });

    await escolher(page, pessoas.link.nome, "Editar acesso", toque);
    const modal = page.getByRole("dialog", { name: "Editar acesso" });
    await expect(modal).toBeVisible();
    await semAnimacao(page);
    const caixa = (await modal.boundingBox())!;
    const janela = page.viewportSize()!;
    expect(caixa.x).toBeGreaterThanOrEqual(0);
    expect(caixa.x + caixa.width).toBeLessThanOrEqual(janela.width);
    await apertar(modal.getByRole("button", { name: "Cancelar" }), toque);
    await expect(modal).toBeHidden();

    if (toque) {
      await apertar(page.getByRole("button", { name: `Ações de ${pessoas.link.nome}` }), toque);
      await expect(page.getByRole("menu")).toBeVisible();
      await semAnimacao(page);
      expect(await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: "[role=menu]" })).toEqual([]);
    }
  });
});
