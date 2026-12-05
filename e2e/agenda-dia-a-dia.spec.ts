import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { agendamentoNoBanco, agendamentoPeloId, agendamentosDo, amanha, atividadesDoAlvo, hoje, limparAgenda, naBahia, pessoaNoBanco, servicoDaAgenda, suspensaNoBanco } from "./agenda";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { apertar } from "./entrar";
import { consultar } from "./banco";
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

test("CA da #83 · criado por uma pessoa, remarcado por outra e cancelado por uma terceira: o histórico mostra as três", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão masculino", { responsaveis: [pessoas.atd.id] });
  const otavio = await pessoaNoBanco("Otávio Histórico", { matricula: "MAT-E2E-HIST" });
  const dia = amanha();
  const historico = detalhe(page).getByRole("list", { name: "Histórico do atendimento" });

  // A: o Atendimento marca pelo “Livre” das 06h30.
  await entrarComo(page, pessoas.atd, `/painel/agenda?dia=${dia}`);
  await page.getByRole("link", { name: `Marcar às 06h30 em ${servico.nome}` }).locator("visible=true").first().click();
  const novo = page.getByRole("dialog", { name: "Novo agendamento" });
  await novo.getByLabel("Quem vai ser atendido *").fill("MAT-E2E-HIST");
  await novo.getByRole("button", { name: `Escolher ${otavio.nome}` }).click();
  await novo.getByRole("radio", { name: "Telefone" }).click();
  await novo.getByRole("button", { name: "Confirmar agendamento" }).click();
  await expect(page.getByText(/^Marcado: Otávio Histórico/)).toBeVisible();

  // B: a recepção remarca para as 10h30.
  await page.context().clearCookies();
  await entrarComo(page, pessoas.admAtd, `/painel/agenda?dia=${dia}`);
  await abrir(page, otavio.nome);
  await detalhe(page).getByRole("button", { name: "Remarcar" }).click();
  await detalhe(page).getByLabel("Dia *").fill(dia);
  await expect(detalhe(page).getByText("Carregando os horários…")).toBeHidden();
  await detalhe(page).getByRole("radio", { name: "10h30, 1 vaga" }).click();
  await detalhe(page).getByLabel("Motivo *").fill("Pediu mais tarde");
  await detalhe(page).getByRole("button", { name: "Remarcar" }).click();
  await detalhe(page).getByRole("button", { name: "Concluir" }).click();

  // C: o Administrador geral cancela.
  await page.context().clearCookies();
  await entrarComo(page, pessoas.adm, `/painel/agenda?dia=${dia}`);
  await abrir(page, otavio.nome);
  await detalhe(page).getByRole("button", { name: "Cancelar atendimento" }).click();
  await detalhe(page).getByLabel("Motivo *").fill("Profissional doente");
  await detalhe(page).getByRole("button", { name: "Cancelar atendimento" }).click();
  await detalhe(page).getByRole("button", { name: "Concluir" }).click();

  const itens = historico.getByRole("listitem");
  await expect(itens).toHaveCount(3);
  await expect(itens.nth(0)).toContainText("Agendado");
  await expect(itens.nth(0)).toContainText(pessoas.atd.nome);
  await expect(itens.nth(1)).toContainText(/De .* às 06h30 para .* às 10h30/);
  await expect(itens.nth(1)).toContainText(pessoas.admAtd.nome);
  await expect(itens.nth(1)).toContainText("Pediu mais tarde");
  await expect(itens.nth(2)).toContainText("Cancelado");
  await expect(itens.nth(2)).toContainText(pessoas.adm.nome);
  await expect(itens.nth(2)).toContainText("Profissional doente");
  // Cada item mostra o dia e a hora em que aconteceu.
  for (let i = 0; i < 3; i++) await expect(itens.nth(i)).toContainText(/\d{2}\/\d{2}/);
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

  // Sem motivo, o botão fica travado (e o servidor também recusa).
  await expect(detalhe(page).getByLabel("Motivo *")).toBeFocused();
  await expect(detalhe(page).getByRole("button", { name: "Cancelar atendimento" })).toBeDisabled();
  await detalhe(page).getByLabel("Motivo *").fill("   ");
  await expect(detalhe(page).getByRole("button", { name: "Cancelar atendimento" })).toBeDisabled();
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

/** Monta a pessoa suspensa e devolve como escolher ela no Novo agendamento, amanhã, no serviço. */
async function suspensaNoNovo(page: Page) {
  const servico = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
  // Dois serviços: nenhum vem escolhido sozinho, e o aviso tem de aparecer sem serviço nem dia.
  await servicoDaAgenda("Passe Livre", { responsaveis: [pessoas.atd.id] });
  const lia = await pessoaNoBanco("Lia Suspensa", { matricula: "MAT-E2E-SUSP" });
  await suspensaNoBanco(servico.id, lia.id);
  const novo = page.getByRole("dialog", { name: "Novo agendamento" });
  const escolher = async () => {
    await page.getByRole("link", { name: "Novo agendamento" }).click();
    await novo.getByLabel("Quem vai ser atendido *").fill("MAT-E2E-SUSP");
    await novo.getByRole("button", { name: `Escolher ${lia.nome}` }).click();
    // O aviso vem logo em “Para quem”, antes de escolher serviço e dia (E29).
    await expect(novo.getByText(new RegExp(`${escapar(lia.nome)} está suspensa por faltas até \\d{2}/\\d{2}/\\d{4}`))).toBeVisible();
    await expect(novo.getByLabel("Serviço *")).toHaveValue("");
    await novo.getByLabel("Serviço *").selectOption({ label: servico.nome });
    await novo.getByLabel("Dia *").fill(amanha());
    await expect(novo.getByText("Carregando os horários…")).toBeHidden();
    await expect(novo.getByText(new RegExp(`${escapar(lia.nome)} está suspensa por faltas até \\d{2}/\\d{2}/\\d{4}`))).toBeVisible();
  };
  return { servico, lia, novo, escolher };
}

test("suspensa: o Atendimento vê o aviso e o botão de marcar fica travado (E68)", async ({ page }) => {
  const { novo, escolher } = await suspensaNoNovo(page);
  await entrarComo(page, pessoas.atd, "/painel/agenda");
  await escolher();
  await expect(novo.getByText("Só o Administrador geral ou o ADM Atendimento pode marcar durante a suspensão.")).toBeVisible();
  await expect(novo.getByRole("button", { name: "Confirmar com exceção" })).toBeDisabled();
});

test("suspensa: o ADM Atendimento marca com o motivo, que vai para a Atividade", async ({ page }) => {
  const { servico, novo, escolher } = await suspensaNoNovo(page);
  await entrarComo(page, pessoas.admAtd, "/painel/agenda");
  await escolher();
  await novo.getByRole("radio", { name: "06h30, 1 vaga" }).click();
  await novo.getByRole("button", { name: "Confirmar com exceção" }).click();
  await expect(novo.getByText("Escreva o motivo para marcar durante a suspensão.")).toBeVisible();
  await expect(novo.getByLabel("Motivo para marcar durante a suspensão *")).toBeFocused();
  await novo.getByLabel("Motivo para marcar durante a suspensão *").fill("Falta com atestado médico");
  await novo.getByRole("button", { name: "Confirmar com exceção" }).click();
  await expect(page.getByText(/^Marcado: Lia Suspensa/)).toBeVisible();

  const marcado = (await agendamentosDo(servico.id)).find((a) => a.estado === "confirmado")!;
  const [registro] = await atividadesDoAlvo(marcado.id);
  expect(registro!.detalhe).toMatchObject({ excecao_suspensao: true, motivo_excecao_suspensao: "Falta com atestado médico" });
});

test("o cadastro da pessoa tem a aba Atendimentos; o Atendimento só vê os dos seus serviços e abre o detalhe", async ({ page }) => {
  const meu = await servicoDaAgenda("Salão masculino", { responsaveis: [pessoas.atd.id] });
  const deOutro = await servicoDaAgenda("Assessoria de outra pessoa");
  const nina = await pessoaNoBanco("Nina Cadastro");
  const dia = amanha();
  const id = await agendamentoNoBanco(meu.id, nina.id, naBahia(dia, "08:00"));
  await agendamentoNoBanco(deOutro.id, nina.id, naBahia(dia, "09:00"));

  await entrarComo(page, pessoas.atd, "/painel/agenda/pessoas");
  await page.getByLabel("Buscar pessoa").fill("Nina Cadastro");
  await page.getByRole("link", { name: nina.nome }).locator("visible=true").first().click();
  await expect(page.getByRole("heading", { name: nina.nome })).toBeVisible();
  await expect(page.getByRole("link", { name: "Pessoas atendidas", exact: true }).first()).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Atendimentos (1)" }).click();
  const lista = page.getByRole("list", { name: `Atendimentos de ${nina.nome}` });
  await expect(lista.getByRole("link")).toHaveCount(1);
  await expect(lista).toContainText(meu.nome);
  await expect(lista).not.toContainText(deOutro.nome);

  await lista.getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`agendamento=${id}`));
  await expect(detalhe(page).getByText("Histórico", { exact: true })).toBeVisible();
});

test.describe("Detalhe no celular", { tag: "@responsivo" }, () => {
  test("toca no cartão, a folha de baixo abre e registra a presença, sem rolagem lateral e com alvos de toque", async ({ page, hasTouch }) => {
    const servico = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
    const helena = await pessoaNoBanco("Helena Toque");
    await agendamentoNoBanco(servico.id, helena.id, jaComecou());

    await entrarComo(page, pessoas.atd, "/painel/agenda", { toque: hasTouch });
    await page.getByLabel("Mostrar").selectOption("meus");
    // O filtro fica salvo e a agenda recarrega: espera antes de tocar no cartão.
    await page.waitForLoadState("networkidle");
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
