import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { agendamentoNoBanco, hoje, limparAgenda, naBahia, pessoaNoBanco, servicoDaAgenda } from "./agenda";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { apertar } from "./entrar";
import { consultar } from "./banco";
import { entrarComo, semAnimacao, semRolagemLateral } from "./responsivo";

// Relatórios de atendimento (E69) pela tela, como a recepção e o Atendimento usariam: a aba, o mês anterior
// pela seta, o serviço no seletor, a troca da lista e o período personalizado. O banco só monta os
// atendimentos que já existiam e confere o resultado.

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "atd" | "admAtd" | "com", PessoaDeTeste>;

test.beforeEach(() => limparAgenda());
test.afterAll(() => limparAgenda());

/** Um dia do mês passado no calendário da Bahia ("2026-11-10"). */
function doMesPassado(dia: number): string {
  const [a, m] = hoje().split("-").map(Number) as [number, number];
  const data = new Date(Date.UTC(a, m - 2, dia));
  return data.toISOString().slice(0, 10);
}

async function concluido(servicoId: string, pessoaId: string, inicio: Date, presencaPor: string) {
  const id = await agendamentoNoBanco(servicoId, pessoaId, inicio, "concluido");
  await consultar((sql) => sql`update agendamento set presenca_por = ${presencaPor}, presenca_em = ${inicio} where id = ${id} returning id`);
  return id;
}

async function cancelado(servicoId: string, pessoaId: string, inicio: Date, porBloqueio = false) {
  const [linha] = await consultar((sql) => sql<{ id: string }[]>`
    insert into agendamento (servico_id, pessoa_atendida_id, inicio, fim, estado, origem, cancelado_por_tipo, cancelado_em, motivo_cancelamento)
    values (${servicoId}, ${pessoaId}, ${inicio}, ${new Date(inicio.getTime() + 30 * 60_000)}, 'cancelado', 'balcao', ${porBloqueio ? "bloqueio" : "equipe"}, ${inicio}, 'Teste e2e')
    returning id`);
  return linha!.id;
}

/** Escolhe o mês passado nos seletores de Mês e de Ano, como a pessoa faria, e espera o endereço mudar. */
async function escolherOMesPassado(page: Page) {
  const [ano, mes] = doMesPassado(1).split("-") as [string, string];
  await page.getByLabel("Ano", { exact: true }).selectOption(ano);
  await page.getByLabel("Mês", { exact: true }).selectOption(String(Number(mes)));
  await expect(page).toHaveURL(new RegExp(`periodo=mes&ref=${ano}-${mes}`));
}

/** O valor de um dos quatro números (Atendimentos realizados, Pessoas atendidas, Faltas, Cancelados). */
const numero = (page: Page, rotulo: string) => page.locator("dl > div").filter({ has: page.getByText(rotulo, { exact: true }) }).locator("dd").first();

/** Um mês passado com 2 concluídos (de pessoas diferentes), 1 falta, 1 pendente, 1 confirmado vencido e 2 cancelados. */
async function mesComAtendimentos(servicoId: string) {
  const [ana, beto] = [await pessoaNoBanco("Ana Relatório", { matricula: "MAT-REL-1" }), await pessoaNoBanco("Beto Relatório")];
  await concluido(servicoId, ana.id, naBahia(doMesPassado(3), "08:00"), pessoas.atd.id);
  await concluido(servicoId, beto.id, naBahia(doMesPassado(4), "09:00"), pessoas.atd.id);
  await agendamentoNoBanco(servicoId, beto.id, naBahia(doMesPassado(5), "08:00"), "faltou");
  await agendamentoNoBanco(servicoId, ana.id, naBahia(doMesPassado(6), "08:00"), "pendente_registro");
  await agendamentoNoBanco(servicoId, ana.id, naBahia(doMesPassado(7), "08:00"), "confirmado");
  await cancelado(servicoId, beto.id, naBahia(doMesPassado(8), "08:00"));
  await cancelado(servicoId, beto.id, naBahia(doMesPassado(8), "09:00"), true);
  return { ana, beto };
}

test("a recepção abre a aba, volta ao mês passado e vê só a presença registrada como realizada", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
  const { ana, beto } = await mesComAtendimentos(servico.id);

  await entrarComo(page, pessoas.admAtd, "/painel/agenda");
  await page.getByRole("navigation", { name: "Seções de Agendamentos" }).getByRole("link", { name: "Relatórios" }).click();
  await expect(page).toHaveURL(/\/painel\/agenda\/relatorios/);
  // Abre no mês atual, com o mês e o ano nos seletores (E69).
  await expect(page.getByLabel("Mês", { exact: true })).toHaveValue(String(Number(hoje().slice(5, 7))));
  await escolherOMesPassado(page);
  await page.getByLabel("Serviço", { exact: true }).selectOption({ label: servico.nome });
  await expect(page).toHaveURL(new RegExp(`servico=${servico.id}`));

  await expect(numero(page, "Atendimentos realizados")).toHaveText("2");
  await expect(numero(page, "Pessoas atendidas")).toHaveText("2");
  await expect(numero(page, "Faltas")).toHaveText("1");
  await expect(numero(page, "Cancelados")).toHaveText("2");
  await expect(page.getByText("1 pela equipe · 1 por bloqueio")).toBeVisible();
  await expect(page.getByText("33,3% das presenças registradas")).toBeVisible();
  // O pendente e o confirmado vencido ficam fora dos totais. A faixa é a mesma da Agenda (E68): conta o Pendente
  // de registro e o “Ver pendentes” leva à lista dele.
  await expect(page.getByRole("alert").filter({ hasText: "1 atendimento com presença pendente" })).toBeVisible();

  const linhas = page.getByTestId("linha-relatorio").locator("visible=true");
  await expect(linhas).toHaveCount(2);
  await expect(linhas.first()).toContainText(beto.nome);
  await expect(linhas.nth(1)).toContainText("MAT-REL-1");
  await expect(linhas.nth(1)).toContainText(ana.nome);

  // A lista no seletor “Mostrar” (E86): contagem do período e do serviço em cada opção; a troca mantém os dois
  // e não leva a tela para o topo.
  const mostrar = page.getByRole("combobox", { name: "Mostrar" });
  await expect(mostrar.locator("option")).toHaveText(["Realizados (2)", "Faltas (1)", "Cancelados (2)"]);
  await mostrar.scrollIntoViewIfNeeded();
  await mostrar.selectOption({ label: "Faltas (1)" });
  await expect(page).toHaveURL(/lista=faltas/);
  await expect(page).toHaveURL(new RegExp(`servico=${servico.id}`));
  await expect(mostrar).toHaveValue("faltas");
  await expect(mostrar).toBeInViewport();
  await expect(numero(page, "Faltas")).toHaveText("1");
  await expect(linhas).toHaveCount(1);
  await expect(linhas.first()).toContainText(beto.nome);
  await expect(linhas.first()).toContainText("Faltou");

  // O Voltar do navegador mostra no seletor a lista do endereço.
  await page.goBack();
  await expect(mostrar).toHaveValue("");
  await expect(linhas).toHaveCount(2);

  await page.getByRole("alert").getByRole("link", { name: "Ver pendentes" }).click();
  await expect(page).toHaveURL(/\/painel\/agenda\?pendentes=1/);
});

test("o Atendimento vê só os seus serviços e o endereço com o serviço de outro dá 403", async ({ page }) => {
  const meu = await servicoDaAgenda("Salão masculino", { responsaveis: [pessoas.atd.id] });
  const deOutro = await servicoDaAgenda("Assessoria jurídica");

  await entrarComo(page, pessoas.atd, "/painel/agenda/relatorios");
  const seletor = page.getByLabel("Serviço", { exact: true });
  await expect(seletor).toHaveValue("meus");
  await expect(seletor.locator("option")).toHaveText(["Meus serviços", meu.nome]);
  await expect(page.getByText(/Você vê só os seus serviços \(.*Salão masculino/)).toBeVisible();

  const resposta = await page.goto(`/painel/agenda/relatorios?servico=${deOutro.id}`);
  expect(resposta?.status()).toBe(403);
  await expect(page.getByText("O Atendimento vê só os relatórios dos serviços pelos quais é responsável.", { exact: false })).toBeVisible();
  expect((await page.goto("/painel/agenda/relatorios?servico=todos"))?.status()).toBe(403);
});

test("a Comunicação não tem Agendamentos nem os Relatórios (403)", async ({ page }) => {
  await entrarComo(page, pessoas.com, "/painel");
  expect((await page.goto("/painel/agenda/relatorios"))?.status()).toBe(403);
});

test("só com o teclado: o dia no campo de data, o ano no seletor e um período personalizado", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
  await mesComAtendimentos(servico.id);
  await entrarComo(page, pessoas.adm, `/painel/agenda/relatorios?servico=${servico.id}`);

  await page.getByRole("link", { name: "Dia", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/periodo=dia/);
  // O dia no campo de data (o calendário do aparelho), digitado pelo teclado.
  await page.getByLabel("Dia", { exact: true }).fill(doMesPassado(3));
  await expect(page).toHaveURL(new RegExp(`periodo=dia&ref=${doMesPassado(3)}`));
  await expect(numero(page, "Atendimentos realizados")).toHaveText("1");

  await page.getByRole("link", { name: "Ano", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "Ano", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveURL(/periodo=ano/);
  await expect(page).toHaveURL(new RegExp(`servico=${servico.id}`));
  const anoPassado = String(Number(hoje().slice(0, 4)) - 1);
  await page.getByLabel("Ano", { exact: true }).focus();
  await page.getByLabel("Ano", { exact: true }).selectOption(anoPassado);
  await expect(page).toHaveURL(new RegExp(`periodo=ano&ref=${anoPassado}`));
  await expect(page.getByRole("heading", { name: anoPassado, exact: true })).toBeAttached();

  await page.getByRole("link", { name: "Personalizado", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("De", { exact: true })).toBeVisible();
  const [de, ate] = [doMesPassado(3), doMesPassado(4)];
  await page.getByLabel("De", { exact: true }).fill(de);
  await page.getByLabel("Até", { exact: true }).fill(ate);
  await page.getByLabel("Até", { exact: true }).press("Enter");
  await expect(page).toHaveURL(new RegExp(`de=${de}&ate=${ate}`));
  await expect(numero(page, "Atendimentos realizados")).toHaveText("2");
  await expect(numero(page, "Faltas")).toHaveText("0");
});

/** As exportações que uma pessoa registrou na Atividade, em ordem (id é uuidv7). */
const exportacoesDe = (pessoaId: string) =>
  consultar((sql) => sql<{ alvo_rotulo: string; detalhe: { formato: string; secoes: string[]; linhas: number } }[]>`
    select alvo_rotulo, detalhe from atividade where acao = 'relatorio.exportar' and ator_id = ${pessoaId} order by id`);

test("Exportar: escolhe a planilha, marca as faltas, gera e baixa; a Atividade registra (E25)", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
  await mesComAtendimentos(servico.id);
  const antes = (await exportacoesDe(pessoas.admAtd.id)).length;
  await entrarComo(page, pessoas.admAtd, "/painel/agenda/relatorios");
  await escolherOMesPassado(page);
  await page.getByLabel("Serviço", { exact: true }).selectOption({ label: servico.nome });
  await expect(page).toHaveURL(new RegExp(`servico=${servico.id}`));

  await page.getByRole("button", { name: "Exportar relatório" }).click();
  const janela = page.getByRole("dialog", { name: "Exportar relatório" });
  await expect(janela.getByText(`· ${servico.nome}`)).toBeVisible();
  // O mês passado já fechou: sem o aviso de período em andamento. Com a lista de nomes marcada, o aviso de LGPD.
  await expect(janela.getByText("O mês ainda não fechou")).toHaveCount(0);
  await expect(janela.getByText("A lista tem dados pessoais")).toBeVisible();

  await janela.getByRole("radio", { name: /Planilha \(Excel\)/ }).click();
  // Na planilha não existe a assinatura.
  await expect(janela.getByRole("checkbox", { name: "Espaço para assinatura do responsável" })).toHaveCount(0);
  await janela.getByRole("checkbox", { name: "Lista de faltas e cancelamentos" }).click();

  const download = page.waitForEvent("download");
  await janela.getByRole("button", { name: "Gerar e baixar" }).click();
  const arquivo = await download;
  expect(arquivo.suggestedFilename()).toMatch(new RegExp(`^relatorio-atendimentos-${doMesPassado(1).slice(0, 7)}-salao-feminino[a-z0-9-]*\.xlsx$`));
  await expect(page.getByText("Arquivo gerado", { exact: true })).toBeVisible();
  await expect(janela).toBeHidden();

  const registros = await exportacoesDe(pessoas.admAtd.id);
  expect(registros).toHaveLength(antes + 1);
  expect(registros.at(-1)).toMatchObject({
    alvo_rotulo: expect.stringContaining(servico.nome),
    detalhe: { formato: "xlsx", secoes: ["resumo", "por_dia", "realizados", "faltas_cancelados"], linhas: 5 },
  });
});

test("Exportar só com o teclado: setas no formato, Espaço nas seções, Esc devolve o foco; “Alterar” leva ao período", async ({ page }) => {
  const servico = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
  await mesComAtendimentos(servico.id);
  await entrarComo(page, pessoas.adm, `/painel/agenda/relatorios?servico=${servico.id}`);
  const botao = page.getByRole("button", { name: "Exportar relatório" });
  await botao.focus();
  await page.keyboard.press("Enter");
  const janela = page.getByRole("dialog", { name: "Exportar relatório" });
  await expect(janela).toBeVisible();
  // O mês atual ainda não terminou (R17).
  await expect(janela.getByText("O mês ainda não fechou")).toBeVisible();

  await janela.getByRole("radio", { name: /^PDF/ }).focus();
  await page.keyboard.press("ArrowRight", { delay: 80 });
  await expect(janela.getByRole("radio", { name: /Planilha/ })).toBeChecked();
  await page.keyboard.press("ArrowLeft", { delay: 80 });
  await expect(janela.getByRole("radio", { name: /^PDF/ })).toBeChecked();

  // Sem as listas, sai o aviso de LGPD; sem nenhuma seção de dados, o botão trava.
  await janela.getByRole("checkbox", { name: "Lista de atendimentos com nome e matrícula" }).focus();
  await page.keyboard.press("Space");
  await expect(janela.getByText("A lista tem dados pessoais")).toHaveCount(0);
  for (const nome of ["Resumo por serviço (realizados, faltas, cancelados)", "Total por dia do período"]) {
    await janela.getByRole("checkbox", { name: nome }).focus();
    await page.keyboard.press("Space");
  }
  await expect(janela.getByText("Marque pelo menos uma seção com dados.")).toBeVisible();
  await expect(janela.getByRole("button", { name: "Gerar e baixar" })).toBeDisabled();

  await page.keyboard.press("Escape");
  await expect(janela).toBeHidden();
  await expect(botao).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(janela).toBeVisible();
  await janela.getByRole("button", { name: "Alterar" }).focus();
  await page.keyboard.press("Enter");
  await expect(janela).toBeHidden();
  await expect(page.getByLabel("Mês", { exact: true })).toBeFocused();
});

test("o Atendimento não exporta o serviço de outro: o servidor responde 403 e nada vai para a Atividade", async ({ page }) => {
  await servicoDaAgenda("Salão masculino", { responsaveis: [pessoas.atd.id] });
  const deOutro = await servicoDaAgenda("Assessoria jurídica");
  const antes = (await exportacoesDe(pessoas.atd.id)).length;
  await entrarComo(page, pessoas.atd, "/painel/agenda/relatorios");
  await expect(page.getByRole("button", { name: "Exportar relatório" }).locator("visible=true")).toBeVisible();
  for (const servico of [deOutro.id, "todos"]) {
    const resposta = await page.request.post("/painel/agenda/relatorios/exportar", {
      data: { periodo: { periodo: "mes", ref: hoje().slice(0, 7) }, servico, formato: "pdf", secoes: ["resumo"] },
    });
    expect(resposta.status()).toBe(403);
  }
  expect(await exportacoesDe(pessoas.atd.id)).toHaveLength(antes);
});

test.describe("Relatórios no celular e no tablet", { tag: "@responsivo" }, () => {
  test("números, Por serviço e a lista em cartões, sem rolagem lateral; o gráfico só do tablet deitado em diante", async ({ page, hasTouch }) => {
    const servico = await servicoDaAgenda("Salão feminino", { responsaveis: [pessoas.atd.id] });
    await mesComAtendimentos(servico.id);
    await entrarComo(page, pessoas.atd, "/painel/agenda/relatorios", { toque: hasTouch });
    await escolherOMesPassado(page);
    await expect(numero(page, "Atendimentos realizados")).toHaveText("2");
    await expect(page.getByRole("heading", { name: "Por serviço" })).toBeVisible();
    await expect(page.getByTestId("linha-relatorio").locator("visible=true")).toHaveCount(2);

    const largo = page.viewportSize()!.width >= RESPONSIVO.menuLateralAPartirDe;
    await expect(page.getByRole("heading", { name: "Atendimentos realizados por dia" })).toBeVisible({ visible: largo });
    await semRolagemLateral(page);
    if (hasTouch) {
      await semAnimacao(page);
      const pequenos = await page.evaluate(alvosDeToquePequenos, RESPONSIVO.alvoDeToque);
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }

    // O Exportar aberto pelo toque: cabe na tela, rola por dentro e os alvos têm o tamanho mínimo.
    await apertar(page.getByRole("button", { name: "Exportar relatório" }).locator("visible=true"), hasTouch);
    const janela = page.getByRole("dialog", { name: "Exportar relatório" });
    await expect(janela).toBeVisible();
    await semRolagemLateral(page);
    if (hasTouch) {
      const pequenos = await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: "[role=dialog]" });
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }
  });
});
