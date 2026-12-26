import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import postgres from "postgres";

import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { codigoTotp } from "../src/lib/acesso/totp";
import { ambienteE2E } from "../playwright.config";
import { acaoDaLinha } from "./responsivo";

// Envia PDFs para a Mídia: por isso roda depois de midia.spec.ts (que começa com a Mídia vazia).
// Tudo é feito pela tela, como uma pessoa faria; o banco só é lido para conferir o resultado.

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "com", PessoaDeTeste>;

async function entrar(page: Page, p: PessoaDeTeste, voltar: string) {
  await page.goto(`/painel/entrar?voltar=${encodeURIComponent(voltar)}`);
  await page.getByLabel("E-mail de trabalho").fill(p.email);
  await page.getByLabel("Senha").fill(p.senha);
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST"),
    page.getByRole("button", { name: /Continuar|Entrar e voltar/ }).click(),
  ]);
  await page.getByLabel("Número 1 de 6").fill(await codigoTotp(p.segredoTotp));
  await page.getByRole("button", { name: "Confirmar e entrar" }).click();
  await page.waitForURL((url) => url.pathname + url.search === voltar);
}

async function consultar<T extends object>(consulta: (sql: postgres.Sql) => Promise<T[]>) {
  const sql = postgres(ambienteE2E.DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    return await consulta(sql);
  } finally {
    await sql.end();
  }
}

async function documentoNoBanco(id: string) {
  const [linha] = await consultar((sql) => sql<{ estado: string; versao: number; confirmou: string | null; texto: string; numero: string }[]>`
    select c.estado, c.versao, p.nome as confirmou, d.texto_pesquisavel as texto, d.numero
    from conteudo c join documento d on d.conteudo_id = c.id left join pessoa_equipe p on p.id = d.confirmado_oficial_por
    where c.id = ${id}`);
  return linha!;
}

/** PDF com texto de verdade, como o edital assinado que o sindicato digitaliza. */
async function pdfComTexto(linhas: string[]) {
  const doc = await PDFDocument.create();
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  const pagina = doc.addPage();
  linhas.forEach((texto, i) => pagina.drawText(texto, { x: 50, y: 700 - i * 24, size: 14, font: fonte }));
  return Buffer.from(await doc.save());
}

/** Dia daqui a N dias, no formato do campo de data ("AAAA-MM-DD"). */
const daquiA = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10);

/** Envia o PDF pelo botão, como a pessoa faria (abre o seletor de arquivos). */
async function enviarPdf(page: Page, nome: string, linhas: string[]) {
  const [seletor] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Enviar PDF|Substituir/ }).click()]);
  await seletor.setFiles({ name: nome, mimeType: "application/pdf", buffer: await pdfComTexto(linhas) });
  await expect(page.getByText(nome)).toBeVisible();
}

const status = (page: Page) => page.getByTestId("status-do-salvamento");
const salvo = (page: Page) => expect(status(page)).toContainText("Salvo automaticamente às");
const idDaUrl = (page: Page) => new URL(page.url()).pathname.split("/").at(-1)!;

test.describe.configure({ mode: "serial" });

const TITULO_EDITAL = "Edital de convocação · Assembleia geral extraordinária";
const NUMERO_EDITAL = "Edital nº 012/2026";
let idEdital = "";

test("CA-US23.1 · o ADM cria o edital pelo menu, envia o PDF e só publica marcando a confirmação oficial", async ({ page }) => {
  await entrar(page, pessoas.adm, "/painel/conteudos");
  await page.getByRole("button", { name: "Criar conteúdo" }).first().click();
  await page.getByRole("menu").getByRole("menuitem", { name: /Edital/ }).click();
  await expect(page.getByRole("heading", { name: "Novo edital", level: 1 })).toBeVisible();

  await page.getByLabel("Título oficial").fill(TITULO_EDITAL);
  await page.getByLabel("Número ou identificação").fill(NUMERO_EDITAL);
  await page.getByLabel("Tipo de edital").selectOption({ label: "Convocação" });
  await page.getByLabel("Data do documento").fill(daquiA(-1));
  await page.getByLabel("Data do evento ou prazo").fill(daquiA(5));
  await page.getByLabel("Hora do evento ou prazo").fill("19:00");
  await page.getByLabel("Resumo").fill("Convoca os trabalhadores rodoviários para a assembleia geral extraordinária.");
  await page.getByLabel("Categoria").selectOption({ label: "Assembleias" });
  await salvo(page);
  idEdital = idDaUrl(page);

  // O texto pesquisável vem do PDF no envio (P3).
  await enviarPdf(page, "edital-012-2026.pdf", ["EDITAL DE CONVOCACAO", "Assembleia geral extraordinaria"]);
  await expect(page.getByLabel("Texto pesquisável")).toHaveValue(/EDITAL DE CONVOCACAO[\s\S]*Assembleia geral extraordinaria/);
  await salvo(page);

  await page.getByRole("button", { name: "Publicar…" }).click();
  const modal = page.getByRole("alertdialog", { name: "Publicar documento oficial?" });
  const publicar = modal.getByRole("button", { name: "Publicar documento" });
  await expect(publicar).toBeDisabled();
  await modal.getByLabel("Confirmo que o PDF é a versão oficial e assinada").check();
  await publicar.click();

  await expect(page.getByText("Documento publicado.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 }).locator("..")).toContainText("Publicado");
  // Prazo daqui a 5 dias: o selo calculado é “Prazo” (C2).
  await expect(page.getByText("Vigência: Prazo").first()).toBeAttached();
  expect(await documentoNoBanco(idEdital)).toMatchObject({ estado: "publicado", versao: 1, confirmou: "Mariana Souza", numero: NUMERO_EDITAL });
});

test("“Visualizar” abre o PDF numa aba nova, no navegador; “Baixar PDF” baixa", async ({ page }) => {
  await entrar(page, pessoas.adm, `/painel/conteudos/documento/${idEdital}`);
  // Abre uma aba nova, e o que chega nela é o PDF para ver no navegador (inline), não para baixar.
  // (O Chromium sem janela dos testes não tem leitor de PDF: por isso a conferência é pela resposta.)
  const [aba, resposta] = await Promise.all([
    page.waitForEvent("popup"),
    page.context().waitForEvent("response", (r) => r.url().includes(`/painel/documentos/${idEdital}/pdf?modo=abrir`)),
    page.getByRole("link", { name: "Visualizar" }).click(),
  ]);
  expect(aba).toBeTruthy();
  expect(resposta.status()).toBe(200);
  expect(resposta.headers()["content-type"]).toBe("application/pdf");
  expect(resposta.headers()["content-disposition"]).toMatch(/^inline; filename="edital-012-2026.pdf"/);
  await aba.close();

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Baixar PDF" }).click()]);
  expect(download.suggestedFilename()).toBe("edital-012-2026.pdf");
});

test("E47 · ligar e desligar “Tem vigência” no edital publicado não deixa aviso de alterações", async ({ page }) => {
  await entrar(page, pessoas.adm, `/painel/conteudos/documento/${idEdital}`);
  const vigencia = page.getByRole("switch", { name: "Este documento tem vigência" });
  const aviso = page.getByText("Há alterações que ainda não estão no site");
  await expect(vigencia).toHaveAttribute("aria-checked", "false");
  await expect(aviso).toHaveCount(0);

  // Cada mudança espera o seu salvamento automático: são duas gravações, como na issue #40.
  await vigencia.click();
  await expect(status(page)).not.toContainText("Salvo automaticamente às");
  await salvo(page);
  await expect(aviso).toBeVisible();

  // Pelo teclado, como no leitor de tela: Espaço desliga, e o estado é anunciado pelo aria-checked.
  await vigencia.focus();
  await page.keyboard.press("Space");
  await expect(vigencia).toHaveAttribute("aria-checked", "false");
  await expect(status(page)).not.toContainText("Salvo automaticamente às");
  await salvo(page);
  await expect(aviso).toHaveCount(0);

  // Ao abrir de novo, continua sem aviso, e nenhuma versão nova foi criada.
  await page.reload();
  await expect(vigencia).toHaveAttribute("aria-checked", "false");
  await expect(aviso).toHaveCount(0);
  expect(await documentoNoBanco(idEdital)).toMatchObject({ estado: "publicado", versao: 1 });
});

test("o número é único por tipo: outro edital com o mesmo número mostra o erro no campo", async ({ page }) => {
  await entrar(page, pessoas.adm, "/painel/conteudos/documento/nova?tipo=edital");
  await page.getByLabel("Título oficial").fill("Outro edital");
  await page.getByLabel("Número ou identificação").fill(` ${NUMERO_EDITAL.toUpperCase()} `);
  await expect(page.locator("#numero")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(`Já existe um edital com o número “${NUMERO_EDITAL}”.`).first()).toBeVisible();
});

test("acordo ou convenção: abrangência, partes e vigência; agendar também pede a confirmação oficial", async ({ page }) => {
  await entrar(page, pessoas.adm, "/painel/conteudos/documento/nova?tipo=acordo");
  await page.getByLabel("Título oficial").fill("Convenção coletiva 2026/2027");
  await page.getByLabel("Número ou identificação").fill("CCT 2026/2027");
  await page.getByLabel("Tipo de acordo").selectOption({ label: "CCT · Convenção coletiva de trabalho" });
  await page.getByLabel("Data do documento").fill(daquiA(-10));
  await page.getByLabel("Início da vigência").fill(daquiA(-10));
  await page.getByLabel("Fim da vigência").fill(daquiA(355));
  await page.getByLabel("Abrangência", { exact: true }).fill("Transporte coletivo urbano de Vitória da Conquista");
  await page.getByLabel("Partes signatárias", { exact: true }).fill("SINTRAVC e sindicato das empresas de transporte");
  await page.getByLabel("Resumo").fill("Reajuste salarial e cláusulas sociais da categoria.");
  await page.getByLabel("Categoria").selectOption({ label: "Acordos e convenções" });
  await enviarPdf(page, "cct-2026-2027.pdf", ["CONVENCAO COLETIVA DE TRABALHO 2026/2027"]);
  await salvo(page);
  const id = idDaUrl(page);

  await page.getByLabel("Agendar").check();
  await page.getByRole("button", { name: "Agendar…" }).click();
  const modal = page.getByRole("alertdialog", { name: "Agendar documento oficial?" });
  await expect(modal.getByRole("button", { name: "Agendar documento" })).toBeDisabled();
  await modal.getByLabel("Confirmo que o PDF é a versão oficial e assinada").check();
  await modal.getByRole("button", { name: "Agendar documento" }).click();

  await expect(page.getByText(/Documento agendado para/)).toBeVisible();
  expect(await documentoNoBanco(id)).toMatchObject({ estado: "agendado", confirmou: "Mariana Souza" });
  // Agendado: trocar o PDF espera o cancelamento do agendamento (E46).
  await expect(page.getByText("Para trocar o PDF, cancele o agendamento antes.").first()).toBeVisible();
});

test("E95 · na Mídia, a Comunicação só encontra o PDF do documento que já foi ao ar", async ({ page }) => {
  const [agendado] = await consultar((sql) => sql<{ id: string }[]>`select id from midia where nome_arquivo = 'cct-2026-2027.pdf'`);
  await entrar(page, pessoas.com, "/painel/midia");
  const busca = page.getByRole("searchbox", { name: "Buscar arquivo" });
  const arquivos = page.getByRole("list", { name: "Arquivos" }).getByRole("link");

  await busca.fill("cct-2026-2027");
  await busca.press("Enter");
  await expect(page.getByText("Nenhum arquivo encontrado")).toBeVisible();
  // Nem pelo endereço direto: nem os detalhes, nem o PDF.
  await page.goto(`/painel/midia?arquivo=${agendado!.id}`);
  await expect(arquivos.first()).toBeVisible();
  await expect(page.getByText("cct-2026-2027.pdf")).toHaveCount(0);
  expect((await page.request.get(`/painel/midia/${agendado!.id}/pdf?modo=abrir`)).status()).toBe(404);

  await busca.fill("edital-012-2026");
  await busca.press("Enter");
  await expect(arquivos.filter({ hasText: "edital-012-2026.pdf" })).toHaveCount(1);
});

test("E96 · a Comunicação edita a notícia com o PDF ainda fora do ar que o ADM anexou: vê o nome, sem o endereço", async ({ browser }) => {
  // O cct-2026-2027.pdf é do acordo agendado acima: escondido da Comunicação na Mídia.
  const adm = await browser.newPage();
  await entrar(adm, pessoas.adm, "/painel/conteudos/noticia/nova");
  await adm.getByLabel("Manchete").fill("Nova convenção coletiva será assinada");
  await salvo(adm);
  const id = idDaUrl(adm);
  try {
    await adm.getByRole("button", { name: "Adicionar anexo" }).click();
    const seletor = adm.getByRole("dialog", { name: "Adicionar anexo" });
    await seletor.getByRole("searchbox", { name: "Buscar na Mídia" }).fill("cct-2026-2027");
    await seletor.getByRole("searchbox", { name: "Buscar na Mídia" }).press("Enter");
    await seletor.getByRole("list", { name: "Arquivos da Mídia" }).getByRole("button", { name: /cct-2026-2027\.pdf/ }).click();
    await seletor.getByRole("button", { name: "Usar este arquivo" }).click();
    await salvo(adm);
    await adm.close();

    const com = await browser.newPage();
    await entrar(com, pessoas.com, `/painel/conteudos/noticia/${id}`);
    const anexos = com.getByRole("list", { name: "Fontes, links e anexos" });
    await expect(anexos.getByText("cct-2026-2027.pdf · Anexo")).toBeVisible();
    await com.getByLabel("Lide").fill("Os trabalhadores podem ler a convenção antes da assembleia.");
    await salvo(com);

    await com.getByRole("button", { name: "Pré-visualizar" }).click();
    const fontes = com.getByRole("region", { name: "Fontes e anexos" });
    await expect(fontes.getByRole("listitem").filter({ hasText: "cct-2026-2027.pdf" })).toBeVisible();
    await expect(fontes.getByRole("link")).toHaveCount(0);
    await com.close();
  } finally {
    await consultar((sql) => sql`delete from midia_uso where dono_id = ${id}`);
    await consultar((sql) => sql`delete from conteudo where id = ${id}`);
  }
});

test("CA-US23.2 · a Comunicação abre o edital para ver e baixar, sem editar, substituir ou remover", async ({ page }) => {
  await entrar(page, pessoas.com, "/painel/conteudos?tipo=edital");
  const linha = page.getByRole("row").filter({ hasText: TITULO_EDITAL });
  // Sem ações do ciclo de vida: do lg ao 2xl o ⋯ aparece só com “Abrir” (#51); fora dessa faixa, não há ⋯.
  const mais = linha.getByRole("button", { name: /Mais ações/ });
  if (await mais.isVisible()) {
    await mais.click();
    await expect(page.getByRole("menuitem")).toHaveText(["Abrir"]);
    await page.keyboard.press("Escape");
    // O menu leva 100 ms para sair (E83): sem esperar, o acaoDaLinha acha que ele ainda está aberto.
    await expect(page.getByRole("menu")).toBeHidden();
  }
  await acaoDaLinha(linha, `Abrir “${TITULO_EDITAL}”`);

  await expect(page.getByText("Você pode ver e baixar este documento")).toBeVisible();
  await expect(page.getByRole("link", { name: "Baixar PDF" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Visualizar" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Publicar|Salvar|Substituir|Enviar PDF|Mais ações/ })).toHaveCount(0);
  await expect(page.getByLabel("Título oficial")).toHaveCount(0);

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Baixar PDF" }).click()]);
  expect(download.suggestedFilename()).toBe("edital-012-2026.pdf");
});

test("RNF06 · evento do edital às 23h30 na Bahia: continua no mesmo dia, grava 02h30 do dia seguinte em UTC e aparece como 15/03/2027", async ({ page }) => {
  await entrar(page, pessoas.adm, "/painel/conteudos/documento/nova?tipo=edital");
  await page.getByLabel("Título oficial").fill("Edital de convocação para a assembleia da noite");
  await page.getByLabel("Número ou identificação").fill("Edital nº 031/2027");
  await page.getByLabel("Tipo de edital").selectOption({ label: "Convocação" });
  await page.getByLabel("Data do documento").fill(daquiA(-1));
  // Perto da meia-noite: em UTC já é o dia seguinte.
  await page.getByLabel("Data do evento ou prazo").fill("2027-03-15");
  await page.getByLabel("Hora do evento ou prazo").fill("23:30");
  await page.getByLabel("Resumo").fill("Convoca os trabalhadores rodoviários para a assembleia da noite.");
  await page.getByLabel("Categoria").selectOption({ label: "Assembleias" });
  await salvo(page);
  await expect(page).toHaveURL(/\/painel\/conteudos\/documento\/[0-9a-f-]+$/);
  const id = idDaUrl(page);

  await page.reload();
  await expect(page.getByLabel("Data do evento ou prazo")).toHaveValue("2027-03-15");
  await expect(page.getByLabel("Hora do evento ou prazo")).toHaveValue("23:30");

  const [linha] = await consultar((sql) => sql<{ utc: string }[]>`
    select to_char(data_evento at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as utc from documento where conteudo_id = ${id}`);
  expect(linha?.utc, "gravado em UTC: 02h30 do dia 16").toBe("2027-03-16 02:30");

  // Publicado, a Comunicação vê o documento com a data em dd/mm/aaaa, no dia certo.
  await enviarPdf(page, "edital-031-2027.pdf", ["EDITAL DE CONVOCACAO", "Assembleia da noite"]);
  await salvo(page);
  await page.getByRole("button", { name: "Publicar…" }).click();
  const modal = page.getByRole("alertdialog", { name: "Publicar documento oficial?" });
  await modal.getByLabel("Confirmo que o PDF é a versão oficial e assinada").check();
  await modal.getByRole("button", { name: "Publicar documento" }).click();
  await expect(page.getByText("Documento publicado.")).toBeVisible();

  await page.context().clearCookies();
  await entrar(page, pessoas.com, `/painel/conteudos/documento/${id}`);
  await expect(page.getByText("15/03/2027 · 23h30")).toBeVisible();
});

test("E95 · edital agendado: restaurar uma versão com outro PDF é recusado, e o PDF confirmado fica", async ({ page }) => {
  const titulo = "Edital de convocação para a assembleia da noite";
  await entrar(page, pessoas.adm, "/painel/conteudos?busca=assembleia+da+noite");
  // O edital que já foi ao ar volta a rascunho, ganha um PDF novo e é agendado.
  await page.getByRole("button", { name: `Mais ações para “${titulo}”` }).click();
  await page.getByRole("menuitem", { name: "Arquivar" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Arquivar" }).click();
  await expect(page.getByText("Conteúdo arquivado", { exact: false }).first()).toBeVisible();
  await page.goto("/painel/conteudos?tipo=arquivados&busca=assembleia+da+noite");
  await page.getByRole("button", { name: `Mais ações para “${titulo}”` }).click();
  await page.getByRole("menuitem", { name: "Restaurar como rascunho" }).click();
  await page.getByRole("alertdialog", { name: "Restaurar como rascunho?" }).getByRole("button", { name: "Restaurar como rascunho" }).click();
  await expect(page.getByText("Restaurado como rascunho.")).toBeVisible();

  const [edital] = await consultar((sql) => sql<{ id: string }[]>`select id from conteudo where titulo = ${titulo}`);
  await page.goto(`/painel/conteudos/documento/${edital!.id}`);
  await enviarPdf(page, "edital-031-2027-corrigido.pdf", ["EDITAL DE CONVOCACAO", "Texto corrigido"]);
  await salvo(page);
  await page.getByLabel("Agendar").check();
  await page.getByRole("button", { name: "Agendar…" }).click();
  const agendar = page.getByRole("alertdialog", { name: "Agendar documento oficial?" });
  await agendar.getByLabel("Confirmo que o PDF é a versão oficial e assinada").check();
  await agendar.getByRole("button", { name: "Agendar documento" }).click();
  await expect(page.getByText(/Documento agendado para/)).toBeVisible();

  await page.getByRole("button", { name: "Mais ações" }).click();
  await page.getByRole("menuitem", { name: "Histórico de versões" }).click();
  const versoes = page.getByRole("dialog", { name: "Histórico de versões" }).getByRole("list", { name: "Versões publicadas" }).getByRole("listitem");
  await versoes.first().getByRole("button", { name: "Restaurar como rascunho" }).click();
  await page.getByRole("alertdialog", { name: "Restaurar a versão 1 como rascunho?" }).getByRole("button", { name: "Restaurar como rascunho" }).click();
  await expect(page.getByText("Para trocar o PDF, cancele o agendamento antes. Ao agendar de novo, você confirma o PDF novo.")).toBeVisible();

  const [pdf] = await consultar((sql) => sql<{ nome: string; estado: string }[]>`
    select m.nome_arquivo as nome, c.estado from documento d join midia m on m.id = d.pdf_midia_id join conteudo c on c.id = d.conteudo_id where c.id = ${edital!.id}`);
  expect(pdf).toEqual({ nome: "edital-031-2027-corrigido.pdf", estado: "agendado" });
});
