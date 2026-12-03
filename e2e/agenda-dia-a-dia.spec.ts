import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { agendamentoNoBanco, agendamentoPeloId, amanha, atividadesDoAlvo, hoje, limparAgenda, naBahia, pessoaNoBanco, servicoDaAgenda } from "./agenda";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { apertar } from "./entrar";
import { consultar } from "./radio";
import { entrarComo, semAnimacao, semRolagemLateral } from "./responsivo";

// O dia a dia da agenda (E68) pela tela, como a recepção e o Atendimento usariam: abrir o atendimento pelo
// cartão (mouse, teclado e toque), registrar a presença, cancelar e remarcar com motivo e a mensagem pronta,
// corrigir a presença, resolver os pendentes pela faixa e a falta que suspende. O banco só monta o que já
// existia antes e confere o resultado.

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "atd" | "admAtd" | "com", PessoaDeTeste>;

test.beforeEach(() => limparAgenda());
test.afterAll(() => limparAgenda());

/** Um horário de hoje que já começou (há 20 minutos, sem voltar para ontem). */
function jaComecou(): Date {
  return new Date(Math.max(Date.now() - 20 * 60_000, naBahia(hoje(), "00:00").getTime()));
}

const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const cartao = (page: Page, nome: string) => page.getByRole("button", { name: new RegExp(`^${escapar(nome)} · `) }).locator("visible=true");
const detalhe = (page: Page) => page.getByRole("dialog");

async function abrir(page: Page, nome: string, toque = false) {
  await apertar(cartao(page, nome), toque);
  await expect(detalhe(page).getByText("Histórico", { exact: true })).toBeVisible();
}

test("abre pelo cartão, registra Atendido e o histórico mostra quem registrou", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
  const ana = await pessoaNoBanco("Ana Presença");
  const id = await agendamentoNoBanco(servico.id, ana.id, jaComecou());

  await entrarComo(page, pessoas.atd, "/painel/agenda");
  await abrir(page, ana.nome);
  await expect(page).toHaveURL(new RegExp(`agendamento=${id}`));
  await expect(detalhe(page).getByRole("heading", { name: new RegExp(`^${escapar(servico.nome)} · `) })).toBeVisible();
  await expect(detalhe(page).getByRole("link", { name: `WhatsApp para ${ana.nome}, abre em outra aba` })).toHaveAttribute("href", "https://wa.me/5577911112222");

  await detalhe(page).getByRole("button", { name: "Atendido", exact: true }).click();
  await expect(page.getByText(`Presença registrada: ${ana.nome} foi atendida.`)).toBeVisible();
  const historico = detalhe(page).getByRole("list", { name: "Histórico do atendimento" });
  await expect(historico.getByText("Presença registrada: Atendido")).toBeVisible();
  await expect(detalhe(page).getByRole("button", { name: "Corrigir presença" })).toBeVisible();
  expect(await agendamentoPeloId(id)).toMatchObject({ estado: "concluido", presenca_por: pessoas.atd.id });

  // Corrigir pede o motivo.
  await detalhe(page).getByRole("button", { name: "Corrigir presença" }).click();
  await detalhe(page).getByRole("button", { name: "Corrigir presença" }).click();
  await expect(detalhe(page).getByText("Escreva o motivo.")).toBeVisible();
  await detalhe(page).getByLabel("Motivo da correção *").fill("Marquei na pessoa errada");
  await detalhe(page).getByRole("button", { name: "Corrigir presença" }).click();
  await expect(page.getByText("Presença corrigida.")).toBeVisible();
  await expect(historico.getByText("Presença corrigida: Atendido → Faltou")).toBeVisible();
  await expect(historico.getByText("Motivo: Marquei na pessoa errada")).toBeVisible();
  expect((await agendamentoPeloId(id)).estado).toBe("faltou");
});

test("cancela com motivo, a mensagem já vem pronta e o WhatsApp abre com ela", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão masculino");
  const bruno = await pessoaNoBanco("Bruno Cancela");
  const dia = amanha();
  const id = await agendamentoNoBanco(servico.id, bruno.id, naBahia(dia, "09:00"));

  await entrarComo(page, pessoas.admAtd, `/painel/agenda?dia=${dia}`);
  await abrir(page, bruno.nome);
  await detalhe(page).getByRole("button", { name: "Cancelar atendimento" }).click();
  await expect(detalhe(page).getByRole("heading", { name: "Cancelar atendimento?" })).toBeVisible();

  // Sem motivo, não cancela.
  await detalhe(page).getByRole("button", { name: "Cancelar atendimento" }).click();
  await expect(detalhe(page).getByText("Escreva o motivo.")).toBeVisible();
  await expect(detalhe(page).getByLabel("Motivo *")).toBeFocused();
  expect((await agendamentoPeloId(id)).estado).toBe("confirmado");

  await detalhe(page).getByLabel("Motivo *").fill("Profissional doente");
  await expect(detalhe(page).getByLabel("Mensagem para a pessoa")).toHaveValue(/foi cancelado\. Motivo: Profissional doente\.$/);
  await detalhe(page).getByRole("button", { name: "Cancelar atendimento" }).click();

  await expect(detalhe(page).getByText("Atendimento cancelado")).toBeVisible();
  const whatsapp = detalhe(page).getByRole("link", { name: `WhatsApp para ${bruno.nome}, abre em outra aba` });
  await expect(whatsapp).toHaveAttribute("href", /^https:\/\/wa\.me\/5577911112222\?text=Ol%C3%A1!.*Profissional%20doente/);
  await expect(whatsapp).toHaveAttribute("target", "_blank");
  await detalhe(page).getByRole("button", { name: "Concluir" }).click();
  await expect(detalhe(page).getByText("Cancelado", { exact: true }).first()).toBeVisible();
  await expect(detalhe(page).getByText("Motivo: Profissional doente").first()).toBeVisible();

  expect(await agendamentoPeloId(id)).toMatchObject({ estado: "cancelado", cancelado_por_tipo: "equipe", motivo_cancelamento: "Profissional doente" });
  expect((await atividadesDoAlvo(id)).map((a) => a.acao)).toEqual(["agendamento.cancelar"]);

  // Fechando, o cartão some da agenda (cancelado não aparece) e o horário volta a ficar livre.
  await page.keyboard.press("Escape");
  await expect(detalhe(page)).toBeHidden();
  await expect(cartao(page, bruno.nome)).toHaveCount(0);
});

test("remarca escolhendo o dia e o horário nos seletores", async ({ page }) => {
  const servico = await servicoDaAgenda("Passe Livre");
  const carla = await pessoaNoBanco("Carla Remarca");
  const dia = amanha();
  const id = await agendamentoNoBanco(servico.id, carla.id, naBahia(dia, "09:00"));

  await entrarComo(page, pessoas.admAtd, `/painel/agenda?dia=${dia}`);
  await abrir(page, carla.nome);
  await detalhe(page).getByRole("button", { name: "Remarcar" }).click();
  await detalhe(page).getByLabel("Dia *").fill(dia);
  await expect(detalhe(page).getByText("Carregando os horários…")).toBeHidden();
  // O horário atual não aparece entre os livres.
  await expect(detalhe(page).getByRole("radio", { name: "09h00, 1 vaga" })).toHaveCount(0);
  await detalhe(page).getByRole("radio", { name: "10h30, 1 vaga" }).click();
  await detalhe(page).getByLabel("Motivo *").fill("A pessoa pediu mais tarde");
  await expect(detalhe(page).getByLabel("Mensagem para a pessoa")).toHaveValue(/foi remarcado para .* às 10h30\./);
  await detalhe(page).getByRole("button", { name: "Remarcar" }).click();

  await expect(detalhe(page).getByText(/^Remarcado para /)).toBeVisible();
  await detalhe(page).getByRole("button", { name: "Concluir" }).click();
  await expect(detalhe(page).getByRole("list", { name: "Histórico do atendimento" }).getByText(/^De .* às 09h00 para .* às 10h30$/)).toBeVisible();
  expect((await agendamentoPeloId(id)).inicio.toISOString()).toBe(naBahia(dia, "10:30").toISOString());
});

test("pelo teclado: Tab até o cartão, Enter abre, Esc fecha e o foco volta ao cartão", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão feminino");
  const davi = await pessoaNoBanco("Davi Teclado");
  const dia = amanha();
  await agendamentoNoBanco(servico.id, davi.id, naBahia(dia, "07:00"));

  await entrarComo(page, pessoas.admAtd, `/painel/agenda?dia=${dia}`);
  const alvo = cartao(page, davi.nome);
  await alvo.focus();
  await page.keyboard.press("Enter");
  await expect(detalhe(page).getByText("Histórico", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(detalhe(page)).toBeHidden();
  await expect(alvo).toBeFocused();
  await expect(page).not.toHaveURL(/agendamento=/);
});

test("a faixa conta os pendentes; Ver pendentes leva ao atendimento e, registrado, a faixa some", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
  const outro = await servicoDaAgenda("Salão de outra pessoa");
  const eva = await pessoaNoBanco("Eva Pendente");
  const ontem = new Date(naBahia(hoje(), "10:00").getTime() - 24 * 60 * 60_000);
  await agendamentoNoBanco(servico.id, eva.id, ontem, "pendente_registro");
  // O pendente de outro serviço não conta para o Atendimento.
  await agendamentoNoBanco(outro.id, eva.id, ontem, "pendente_registro");

  await entrarComo(page, pessoas.atd, "/painel/agenda");
  await expect(page.getByText("1 atendimento com presença pendente")).toBeVisible();
  await page.getByRole("button", { name: "Ver pendentes" }).click();
  await expect(page.getByRole("dialog", { name: "Presença pendente" })).toBeVisible();
  await page.getByRole("button", { name: new RegExp(escapar(eva.nome)) }).click();
  await detalhe(page).getByRole("button", { name: "Faltou", exact: true }).click();
  await expect(page.getByText(/^Falta registrada\./)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("1 atendimento com presença pendente")).toBeHidden();
});

test("a 2ª falta do mês suspende e o detalhe mostra até quando", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão masculino", { responsaveis: [pessoas.atd.id] });
  const fabio = await pessoaNoBanco("Fábio Falta");
  // Uma falta já registrada neste mês (hoje, mais cedo).
  await agendamentoNoBanco(servico.id, fabio.id, naBahia(hoje(), "00:00"), "faltou");
  const id = await agendamentoNoBanco(servico.id, fabio.id, jaComecou());

  await entrarComo(page, pessoas.atd, `/painel/agenda?agendamento=${id}`);
  await expect(detalhe(page).getByText("Histórico", { exact: true })).toBeVisible();
  await detalhe(page).getByRole("button", { name: "Faltou", exact: true }).click();
  await expect(page.getByText(new RegExp(`${fabio.nome} está suspensa por faltas até \\d{2}/\\d{2}/\\d{4}`))).toBeVisible();
  await expect(detalhe(page).getByText(/^Suspensa por faltas até /)).toBeVisible();
  const [suspensao] = await consultar((sql) => sql<{ id: string }[]>`select id from suspensao where pessoa_atendida_id = ${fabio.id}`);
  expect(suspensao).toBeTruthy();
});

test("nos serviços de outra pessoa, o Atendimento não abre o cartão (só consulta, E10)", async ({ page }) => {
  const deOutro = await servicoDaAgenda("Assessoria de outra pessoa");
  const gil = await pessoaNoBanco("Gil Consulta");
  const dia = amanha();
  await agendamentoNoBanco(deOutro.id, gil.id, naBahia(dia, "08:00"));

  await entrarComo(page, pessoas.atd, `/painel/agenda?dia=${dia}`);
  await page.getByLabel("Mostrar").selectOption("todos");
  await expect(page.getByTestId("agendamento").filter({ hasText: gil.nome }).locator("visible=true")).toBeVisible();
  await expect(cartao(page, gil.nome)).toHaveCount(0);
});

test.describe("Detalhe no celular", { tag: "@responsivo" }, () => {
  test("toca no cartão, a folha de baixo abre e registra a presença, sem rolagem lateral e com alvos de toque", async ({ page, hasTouch }) => {
    const servico = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
    const helena = await pessoaNoBanco("Helena Toque");
    await agendamentoNoBanco(servico.id, helena.id, jaComecou());

    await entrarComo(page, pessoas.atd, "/painel/agenda", { toque: hasTouch });
    await page.getByLabel("Mostrar").selectOption("meus");
    await abrir(page, helena.nome, hasTouch);
    await semRolagemLateral(page);
    if (hasTouch) {
      await semAnimacao(page);
      const pequenos = await page.evaluate(alvosDeToquePequenos, RESPONSIVO.alvoDeToque);
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }
    await apertar(detalhe(page).getByRole("button", { name: "Atendido", exact: true }), hasTouch);
    await expect(detalhe(page).getByRole("list", { name: "Histórico do atendimento" }).getByText("Presença registrada: Atendido")).toBeVisible();
  });
});
