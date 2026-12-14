import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { somarDias } from "../src/lib/datas";
import { agendamentoNoBanco, agendamentosDo, amanha, limparAgenda, MARCA_PESSOA, naBahia, pessoaNoBanco, servicoDaAgenda } from "./agenda";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { apertar } from "./entrar";
import { consultar } from "./banco";
import { entrarComo, semAnimacao, semRolagemLateral } from "./responsivo";

// Agenda virtual da equipe (E67) pela tela, como cada pessoa usaria: a recepção (ADM Atendimento) marca
// para quem acabou de cadastrar, o horário lotado some, o limite do mês pede a exceção com motivo e o
// Atendimento só marca nos seus serviços. O banco só é lido para conferir o resultado e para montar o
// que já existia antes (um horário ocupado, um atendimento no mês).

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "atd" | "admAtd" | "com", PessoaDeTeste>;

test.beforeEach(() => limparAgenda());
test.afterAll(() => limparAgenda());

const painel = (page: Page) => page.getByRole("dialog", { name: "Novo agendamento" });

async function abrirNovo(page: Page, toque = false) {
  await apertar(page.getByRole("link", { name: "Novo agendamento" }), toque);
  await expect(painel(page).getByRole("heading", { name: "Novo agendamento" })).toBeVisible();
}

/** Busca e escolhe a pessoa no painel. */
async function escolherPessoa(page: Page, termo: string, nome: string, toque = false) {
  await painel(page).getByLabel("Quem vai ser atendido *").fill(termo);
  await expect(painel(page).getByText(/pessoa(s)? encontrada/)).toBeVisible();
  await apertar(painel(page).getByRole("button", { name: `Escolher ${nome}` }), toque);
  await expect(painel(page).getByRole("button", { name: "Trocar a pessoa" })).toBeVisible();
}

async function escolherServicoEDia(page: Page, servico: string, dia: string) {
  await painel(page).getByLabel("Serviço *").selectOption({ label: servico });
  await painel(page).getByLabel("Dia *").fill(dia);
  await expect(painel(page).getByText("Carregando os horários…")).toBeHidden();
}

test("CA da #82 · a recepção marca num serviço de outra pessoa para alguém cadastrado na hora", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
  const dia = amanha();

  // Sem Visão geral, a recepção entra direto na Agenda.
  await entrarComo(page, pessoas.admAtd, "/painel");
  await expect(page).toHaveURL(/\/painel\/agenda$/);
  await expect(page.getByRole("heading", { level: 1, name: "Agendamentos" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Agenda", exact: true })).toHaveAttribute("aria-current", "page");

  await abrirNovo(page);
  const nome = `Pessoa Nova ${MARCA_PESSOA}`;
  await painel(page).getByLabel("Quem vai ser atendido *").fill(nome);
  await expect(painel(page).getByText("Ninguém encontrado com essa busca.")).toBeVisible();
  await painel(page).getByRole("button", { name: "Cadastrar pessoa" }).click();
  // O nome digitado na busca já vem no cadastro.
  await expect(painel(page).getByLabel("Nome *")).toHaveValue(nome);
  await painel(page).getByLabel("Celular *").fill("(77) 98765-4321");
  await painel(page).getByLabel("Empresa *").fill("Viação Conquista");
  await painel(page).getByRole("button", { name: "Salvar e escolher" }).click();
  await expect(painel(page).getByText(nome, { exact: true })).toBeVisible();

  await escolherServicoEDia(page, servico.nome, dia);
  await painel(page).getByRole("radio", { name: "06h30, 1 vaga" }).click();
  await painel(page).getByRole("radio", { name: "Telefone" }).click();
  await painel(page).getByRole("button", { name: "Confirmar agendamento" }).click();

  await expect(page.getByText(/^Marcado: Pessoa Nova/)).toBeVisible();
  await expect(painel(page)).toBeHidden();
  // A agenda vai para o dia marcado e mostra a pessoa.
  await expect(page).toHaveURL(new RegExp(`dia=${dia}`));
  await expect(page.getByTestId("agendamento").filter({ hasText: nome }).locator("visible=true")).toBeVisible();

  const [gravado] = await agendamentosDo(servico.id);
  expect(gravado).toMatchObject({ pessoa: nome, origem: "telefone", estado: "confirmado", criado_por: pessoas.admAtd.id, excecao_limite: false });
  expect(gravado!.inicio.toISOString()).toBe(naBahia(dia, "06:30").toISOString());
  const [registro] = await consultar((sql) => sql<{ acao: string; ator_id: string; detalhe: Record<string, unknown> }[]>`
    select acao, ator_id, detalhe from atividade where alvo_id = ${gravado!.id} order by id`);
  expect(registro).toMatchObject({ acao: "agendamento.criar", ator_id: pessoas.admAtd.id, detalhe: { origem: "telefone", servico_id: servico.id } });
});

test("horário lotado não aparece para marcar", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão masculino");
  const ocupante = await pessoaNoBanco("Ocupante");
  const marta = await pessoaNoBanco("Marta Ferreira", { matricula: "MAT-E2E-1" });
  const dia = amanha();
  await agendamentoNoBanco(servico.id, ocupante.id, naBahia(dia, "06:00"));

  await entrarComo(page, pessoas.adm, "/painel/agenda");
  await abrirNovo(page);
  await escolherPessoa(page, "mat-e2e-1", marta.nome);
  await escolherServicoEDia(page, servico.nome, dia);
  await expect(painel(page).getByRole("radio", { name: /^06h30/ })).toBeVisible();
  await expect(painel(page).getByRole("radio", { name: /^06h00/ })).toHaveCount(0);
});

/** Internet lenta: cada pedido da Agenda ao servidor (a busca dos horários, por exemplo) demora 1 s. */
const internetLenta = (page: Page) =>
  page.route("**/painel/agenda**", async (rota) => {
    if (rota.request().method() === "POST") await new Promise((pronto) => setTimeout(pronto, 1_000));
    await rota.continue();
  });

/** Abre o painel pelo horário livre das 06h30 de amanhã, que já vem escolhido. */
async function abrirPeloHorario(page: Page, servico: string) {
  await entrarComo(page, pessoas.adm, `/painel/agenda?dia=${amanha()}`);
  await page.getByRole("link", { name: `Marcar às 06h30 em ${servico}` }).locator("visible=true").click();
  await expect(painel(page).getByRole("radio", { name: /^06h30/ })).toBeChecked();
}

test("confirmar logo depois de escolher a pessoa, com os horários recarregando, marca o horário já escolhido", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão feminino");
  const rita = await pessoaNoBanco("Rita Depressa", { matricula: "MAT-E2E-5" });
  await abrirPeloHorario(page, servico.nome);

  await internetLenta(page);
  await escolherPessoa(page, "MAT-E2E-5", rita.nome);
  await expect(painel(page).getByText("Carregando os horários…")).toBeVisible();
  await painel(page).getByRole("button", { name: "Confirmar agendamento" }).click();
  await expect(page.getByText(/^Marcado: Rita Depressa/)).toBeVisible();
  const gravados = await agendamentosDo(servico.id);
  expect(gravados).toHaveLength(1);
  expect(gravados[0]!.inicio.toISOString()).toBe(naBahia(amanha(), "06:30").toISOString());
});

test("Enter com os horários recarregando não envia nem mostra erro, e o horário continua escolhido", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão feminino");
  const rita = await pessoaNoBanco("Rita Teclado", { matricula: "MAT-E2E-6" });
  await abrirPeloHorario(page, servico.nome);

  await internetLenta(page);
  await escolherPessoa(page, "MAT-E2E-6", rita.nome);
  await expect(painel(page).getByText("Carregando os horários…")).toBeVisible();
  await painel(page).getByLabel("Dia *").press("Enter");
  await expect(painel(page).getByRole("radio", { name: /^06h30/ })).toBeChecked();
  await expect(painel(page).getByText("Escolha um horário livre.")).toHaveCount(0);
  await expect(painel(page).getByRole("button", { name: "Confirmar agendamento" })).toBeEnabled();
  expect(await agendamentosDo(servico.id)).toHaveLength(0);
});

test("se a busca dos horários falha, o erro aparece e o Confirmar volta", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão feminino");
  await abrirPeloHorario(page, servico.nome);

  // A conexão cai 1 s depois do pedido: dá tempo de ver o botão desativado.
  await page.route("**/painel/agenda**", async (rota) => {
    if (rota.request().method() !== "POST") return rota.continue();
    await new Promise((pronto) => setTimeout(pronto, 1_000));
    await rota.abort();
  });
  const confirmar = painel(page).getByRole("button", { name: "Confirmar agendamento" });
  await painel(page).getByLabel("Dia *").fill(somarDias(amanha(), 1));
  await expect(confirmar).toBeDisabled();
  await expect(painel(page).getByText("Sem conexão com o servidor.")).toBeVisible();
  await expect(confirmar).toBeEnabled();
});

test("1 ativo no serviço impede outro; limite do mês pede a exceção com motivo", async ({ page }) => {
  const servico = await servicoDaAgenda("Passe Livre", { limiteMensal: 1, capacidade: 5 });
  const comAtivo = await pessoaNoBanco("José Carlos", { celular: "77933334444" });
  const noLimite = await pessoaNoBanco("Gilson Araújo", { matricula: "MAT-E2E-2" });
  const dia = amanha();
  await agendamentoNoBanco(servico.id, comAtivo.id, naBahia(dia, "21:00"));
  // Um pendente de registro no mesmo mês ocupa o limite (RN26).
  await agendamentoNoBanco(servico.id, noLimite.id, naBahia(dia, "06:00"), "pendente_registro");

  await entrarComo(page, pessoas.admAtd, "/painel/agenda");
  await abrirNovo(page);
  // Busca pelo celular, com máscara.
  await escolherPessoa(page, "(77) 93333-4444", comAtivo.nome);
  await escolherServicoEDia(page, servico.nome, dia);
  await expect(painel(page).getByText("Já tem horário marcado neste serviço")).toBeVisible();
  await expect(painel(page).getByRole("button", { name: "Confirmar agendamento" })).toBeDisabled();

  await painel(page).getByRole("button", { name: "Trocar a pessoa" }).click();
  await escolherPessoa(page, "MAT-E2E-2", noLimite.nome);
  await expect(painel(page).getByText(/Limite do mês atingido: .* usou 1 de 1/)).toBeVisible();
  await painel(page).getByRole("radio", { name: /^07h00/ }).click();
  await painel(page).getByRole("button", { name: "Confirmar com exceção" }).click();
  await expect(painel(page).getByText("Escreva o motivo da exceção ao limite.")).toBeVisible();
  await expect(painel(page).getByLabel("Motivo da exceção *")).toBeFocused();
  await painel(page).getByLabel("Motivo da exceção *").fill("Retorno pedido pela empresa");
  await painel(page).getByRole("button", { name: "Confirmar com exceção" }).click();
  await expect(page.getByText(/^Marcado: Gilson/)).toBeVisible();

  const gravados = await agendamentosDo(servico.id);
  expect(gravados.find((g) => g.pessoa === noLimite.nome && g.estado === "confirmado")).toMatchObject({
    excecao_limite: true,
    motivo_excecao: "Retorno pedido pela empresa",
    criado_por: pessoas.admAtd.id,
  });
  await expect(page.getByTestId("agendamento").filter({ hasText: noLimite.nome }).locator("visible=true").getByText("Exceção ao limite")).toBeVisible();
});

test("CA-US33.1, US33.3 e US33.4 · o Atendimento abre em Meus serviços, vê os outros só para consultar e o filtro fica salvo", async ({ page }) => {
  const seu = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
  const deOutro = await servicoDaAgenda("Assessoria jurídica");
  const alguem = await pessoaNoBanco("Rita Alves");
  const dia = amanha();
  await agendamentoNoBanco(deOutro.id, alguem.id, naBahia(dia, "08:00"));
  await consultar((sql) => sql`update pessoa_equipe set filtro_agenda = null where id = ${pessoas.atd.id} returning id`);

  await entrarComo(page, pessoas.atd, "/painel");
  await expect(page).toHaveURL(/\/painel\/agenda$/);
  await page.goto(`/painel/agenda?dia=${dia}`);
  const filtro = page.getByLabel("Mostrar");
  await expect(filtro).toHaveValue("meus");
  await expect(page.getByRole("heading", { name: seu.nome })).toBeVisible();
  await expect(page.getByRole("heading", { name: deOutro.nome })).toHaveCount(0);

  await filtro.selectOption({ label: "Todos os serviços" });
  const coluna = page.getByTestId("coluna-servico").filter({ has: page.getByRole("heading", { name: deOutro.nome }) });
  await expect(coluna.getByText("Somente consulta")).toBeVisible();
  // Nos serviços de outros: a grade e o nome, sem abrir nada e sem marcar (RN56).
  await expect(coluna.getByTestId("agendamento").filter({ hasText: alguem.nome })).toBeVisible();
  await expect(coluna.getByRole("link")).toHaveCount(0);
  await expect(page.getByTestId("coluna-servico").filter({ has: page.getByRole("heading", { name: seu.nome }) }).getByRole("link").first()).toBeVisible();

  // Filtro salvo: volta “Todos os serviços” ao abrir de novo.
  await page.reload();
  await expect(page.getByLabel("Mostrar")).toHaveValue("todos");

  // O Novo agendamento só oferece os seus serviços.
  await abrirNovo(page);
  await expect(painel(page).getByRole("option", { name: seu.nome })).toHaveCount(1);
  await expect(painel(page).getByRole("option", { name: deOutro.nome })).toHaveCount(0);
});

test("só com o teclado: busca, escolhe, horário pelas setas, confirma; Esc fecha e o foco volta", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão masculino");
  const marta = await pessoaNoBanco("Marta Teclado", { matricula: "MAT-E2E-3" });
  const dia = amanha();

  await entrarComo(page, pessoas.adm, "/painel/agenda");
  const novo = page.getByRole("link", { name: "Novo agendamento" });
  await novo.focus();
  await page.keyboard.press("Enter");
  await expect(painel(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(painel(page)).toBeHidden();
  await expect(novo).toBeFocused();
  // Fechar tira o ?novo=1 do endereço: o Enter de novo só reabre depois disso.
  await expect(page).not.toHaveURL(/novo=1/);

  await page.keyboard.press("Enter");
  const busca = painel(page).getByLabel("Quem vai ser atendido *");
  await busca.focus();
  await page.keyboard.type("MAT-E2E-3");
  await expect(painel(page).getByText("1 pessoa encontrada.")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(painel(page).getByRole("button", { name: `Escolher ${marta.nome}` })).toBeFocused();
  await page.keyboard.press("Enter");

  await painel(page).getByLabel("Serviço *").selectOption({ label: servico.nome });
  await painel(page).getByLabel("Dia *").fill(dia);
  const primeiro = painel(page).getByRole("radio", { name: /^06h00/ });
  await primeiro.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight", { delay: 80 });
  await expect(painel(page).getByRole("radio", { name: /^06h30/ })).toBeChecked();
  // Enter no rádio não envia (padrão do Radix); o foco vai ao botão e o Enter confirma.
  await painel(page).getByRole("button", { name: "Confirmar agendamento" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/^Marcado: Marta Teclado/)).toBeVisible();
  expect((await agendamentosDo(servico.id))[0]!.inicio.toISOString()).toBe(naBahia(dia, "06:30").toISOString());
});

test("o servidor nega a Agenda para a Comunicação (403)", async ({ page }) => {
  await entrarComo(page, pessoas.com, "/painel");
  const resposta = await page.goto("/painel/agenda");
  expect(resposta?.status()).toBe(403);
});

test.describe("Agenda no celular", { tag: "@responsivo" }, () => {
  test("o Atendimento marca pelo “Livre” na folha de baixo, sem rolagem lateral e com alvos de toque", async ({ page, hasTouch }) => {
    const servico = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
    const ana = await pessoaNoBanco("Ana Toque", { matricula: "MAT-E2E-4" });
    const dia = amanha();

    await entrarComo(page, pessoas.atd, `/painel/agenda?dia=${dia}`, { toque: hasTouch });
    await page.getByLabel("Mostrar").selectOption("meus");
    const livre = page.getByRole("link", { name: `Marcar às 06h30 em ${servico.nome}` }).locator("visible=true");
    await expect(livre).toBeVisible();
    await semRolagemLateral(page);
    if (hasTouch) {
      await semAnimacao(page);
      const pequenos = await page.evaluate(alvosDeToquePequenos, RESPONSIVO.alvoDeToque);
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }

    await apertar(livre, hasTouch);
    await expect(painel(page).getByRole("heading", { name: "Novo agendamento" })).toBeVisible();
    // Veio do horário: serviço, dia e horário já escolhidos.
    await expect(painel(page).getByLabel("Serviço *")).toHaveValue(servico.id);
    await expect(painel(page).getByRole("radio", { name: /^06h30/ })).toBeChecked();
    await escolherPessoa(page, "MAT-E2E-4", ana.nome, hasTouch);
    await semRolagemLateral(page);
    if (hasTouch) {
      await semAnimacao(page);
      const noPainel = await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: '[role="dialog"]' });
      expect(noPainel.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }
    await apertar(painel(page).getByRole("button", { name: "Confirmar agendamento" }), hasTouch);
    await expect(page.getByText(/^Marcado: Ana Toque/)).toBeVisible();
    await expect(page.getByTestId("agendamento").filter({ hasText: ana.nome }).locator("visible=true")).toBeVisible();
    expect(await agendamentosDo(servico.id)).toHaveLength(1);
  });
});
