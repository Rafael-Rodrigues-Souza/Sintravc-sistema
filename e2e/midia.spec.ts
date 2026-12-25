import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";
import { strToU8, zipSync } from "fflate";
import postgres from "postgres";
import sharp from "sharp";

import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { codigoTotp } from "../src/lib/acesso/totp";
import { heicQueDeclara, office, openDocument, pdfAdulterado, zipQueDeclara } from "../src/testes/arquivos/gerar";
import { ambienteE2E, RESPONSIVO } from "../playwright.config";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { consultar } from "./banco";
import { limparBeneficios, parceiroNoBanco, prepararBeneficios } from "./parceiros";
import { pedidoEmPedacos } from "./pedido-em-pedacos";
import { entrarComo, pdfComTexto, semAnimacao, semRolagemLateral, telaEstreita, TOLERANCIA } from "./responsivo";

type Pessoas = Record<"com" | "atd", PessoaDeTeste>;
const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Pessoas;

async function entrar(page: Page, p: PessoaDeTeste, voltar = "/painel/midia") {
  await page.goto(`/painel/entrar?voltar=${encodeURIComponent(voltar)}`);
  await page.getByLabel("E-mail de trabalho").fill(p.email);
  await page.getByLabel("Senha").fill(p.senha);
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST"),
    page.getByRole("button", { name: /Continuar|Entrar e voltar/ }).click(),
  ]);
  await expect(page.getByRole("heading", { name: "Digite o código" })).toBeVisible();
  await page.getByLabel("Número 1 de 6").fill(await codigoTotp(p.segredoTotp));
  await page.getByRole("button", { name: "Confirmar e entrar" }).click();
}

async function imagem(formato: "png" | "gif") {
  return sharp({ create: { width: 640, height: 360, channels: 3, background: "#02488d" } })
    .toFormat(formato)
    .toBuffer();
}

async function enviar(page: Page, nome: string, buffer: Buffer, mimeType: string) {
  await page.getByTestId("entrada-arquivos").setInputFiles({ name: nome, mimeType, buffer });
}

/** Cria no navegador um DataTransfer com um arquivo (ou só texto), como o sistema faz ao arrastar. */
async function arrastado(page: Page, conteudo: { nome: string; tipo: string; buffer: Buffer } | { texto: string }) {
  return page.evaluateHandle((c) => {
    const dados = new DataTransfer();
    if ("texto" in c) {
      dados.setData("text/plain", c.texto);
      dados.setData("text/uri-list", c.texto);
    } else {
      const bytes = Uint8Array.from(atob(c.base64), (letra) => letra.charCodeAt(0));
      dados.items.add(new File([bytes], c.nome, { type: c.tipo }));
    }
    return dados;
  }, "texto" in conteudo ? conteudo : { nome: conteudo.nome, tipo: conteudo.tipo, base64: conteudo.buffer.toString("base64") });
}

async function soltar(page: Page, nome: string, buffer: Buffer, tipo: string) {
  const area = page.getByTestId("area-de-soltar");
  const dados = await arrastado(page, { nome, tipo, buffer });
  // Entra pelo seletor de filtro (um filho qualquer), como o mouse faria.
  await seletor(page).dispatchEvent("dragenter", { dataTransfer: dados });
  await expect(page.getByText("Solte os arquivos para enviar")).toBeVisible();
  await area.dispatchEvent("dragover", { dataTransfer: dados });
  await area.dispatchEvent("drop", { dataTransfer: dados });
  await expect(page.getByText("Solte os arquivos para enviar")).toBeHidden();
}

/** O filtro da Mídia (E85): um seletor com nome para o leitor de tela. */
const seletor = (page: Page) => page.getByRole("combobox", { name: "Mostrar" });
const opcao = (page: Page, valor: string) => seletor(page).locator(`option[value="${valor}"]`);

/** Documento de texto do LibreOffice (ODT) mínimo: o tipo vem da entrada `mimetype`, a primeira do ZIP. */
function odt() {
  return Buffer.from(
    zipSync({
      mimetype: [strToU8("application/vnd.oasis.opendocument.text"), { level: 0 }],
      "content.xml": strToU8('<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"/>'),
    }),
  );
}

function cartao(page: Page, nome: string) {
  return page.getByRole("list", { name: "Arquivos" }).getByRole("link").filter({ hasText: nome });
}

async function atividadesDaMidia(rotulo: string) {
  const sql = postgres(ambienteE2E.DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    const linhas = await sql<{ acao: string }[]>`
      select acao from atividade where area = 'midia' and alvo_rotulo = ${rotulo} order by id`;
    return linhas.map((l) => l.acao);
  } finally {
    await sql.end();
  }
}

test.describe.configure({ mode: "serial" });

test("US27 · Comunicação envia, descreve e exclui um arquivo da Mídia", async ({ page }) => {
  await entrar(page, pessoas.com);
  await expect(page.getByRole("heading", { name: "Mídia", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "A Mídia ainda está vazia" })).toBeVisible();

  // Envio com sucesso: aparece na grade, com a imagem servida pelo armazenamento.
  await enviar(page, "assembleia-outubro.png", await imagem("png"), "image/png");
  await expect(page.getByText("assembleia-outubro.png está na Mídia.")).toBeVisible();
  const card = cartao(page, "assembleia-outubro.png");
  await expect(card).toBeVisible();
  await expect(card).toContainText("PNG · 640 × 360");
  await expect(card).toContainText("Sem uso");
  await expect(card).toContainText("Sem alt");
  await expect
    .poll(() => card.locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBe(640);
  await expect(opcao(page, "sem_alt")).toHaveText("Sem texto alternativo (1)");

  // Formato recusado (C1: o exemplo de erro é um formato realmente não aceito).
  await enviar(page, "convite-assembleia.gif", await imagem("gif"), "image/gif");
  const erro = page.getByRole("alert").filter({ hasText: "convite-assembleia.gif" });
  await expect(erro).toContainText("Formato não aceito.");
  await expect(erro.getByRole("button", { name: "Tentar outro arquivo" })).toBeVisible();

  // Detalhes: texto alternativo e legenda.
  await card.click();
  const detalhes = page.getByRole("complementary", { name: "Detalhes do arquivo" });
  await expect(detalhes.getByLabel("Nome do arquivo")).toHaveValue("assembleia-outubro.png");
  await detalhes.getByLabel("Texto alternativo *").fill("Trabalhadores reunidos em assembleia na sede do sindicato");
  await detalhes.getByLabel("Legenda e crédito").fill("Foto: Comunicação/SINTRAVC");
  await detalhes.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Alterações salvas.")).toBeVisible();
  await expect(opcao(page, "sem_alt")).toHaveText("Sem texto alternativo (0)");
  await expect(card).not.toContainText("Sem alt");

  // Excluir pede confirmação (AlertDialog) e vai para a Atividade.
  await detalhes.getByRole("button", { name: "Excluir arquivo" }).click();
  const confirmacao = page.getByRole("alertdialog", { name: "Excluir arquivo da Mídia?" });
  await expect(confirmacao).toContainText("“assembleia-outubro.png” não está em uso");
  await confirmacao.getByRole("button", { name: "Excluir arquivo" }).click();
  await expect(page.getByText("assembleia-outubro.png foi excluído.")).toBeVisible();
  await expect(cartao(page, "assembleia-outubro.png")).toHaveCount(0);

  expect(await atividadesDaMidia("assembleia-outubro.png")).toEqual(["midia.enviar", "midia.excluir"]);
});

test("E89 · foto e documento adulterados são recusados com a mensagem na tela, e o envio sem tamanho também", async ({ page, baseURL }) => {
  await entrar(page, pessoas.com);
  await expect(page.getByRole("heading", { name: "Mídia", level: 1 })).toBeVisible();

  await enviar(page, "foto-enorme.heic", Buffer.from(heicQueDeclara(12_000, 12_000)), "image/heic");
  await expect(page.getByRole("alert").filter({ hasText: "foto-enorme.heic" })).toContainText(
    "Esta foto é grande demais (mais de 65 megapixels). Diminua o tamanho dela e envie de novo.",
  );
  await enviar(page, "ata-adulterada.docx", Buffer.from(zipQueDeclara(office("docx"), 4_000_000_000, { zip64: true })), "application/octet-stream");
  await expect(page.getByRole("alert").filter({ hasText: "ata-adulterada.docx" })).toContainText("Formato não aceito.");

  // Pedido montado fora do navegador, com a sessão da pessoa e sem dizer o tamanho.
  const cookie = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  expect(
    await pedidoEmPedacos(`${baseURL}/api/midia`, 30, { cookie, origin: baseURL!, "content-type": "multipart/form-data; boundary=x" }),
  ).toBe(411);
});

test("E95 · PDF adulterado e documento com macro são recusados, e o site responde enquanto o PDF é lido", async ({ page, request }) => {
  await entrar(page, pessoas.com);
  await expect(page.getByRole("heading", { name: "Mídia", level: 1 })).toBeVisible();
  const recusado = (nome: string) => expect(page.getByRole("alert").filter({ hasText: nome })).toContainText("Formato não aceito.", { timeout: 15_000 });

  await enviar(page, "ata-com-macro.odt", Buffer.from(openDocument("odt", { "Basic/Standard/Module1.xml": strToU8("<x/>") })), "application/octet-stream");
  await recusado("ata-com-macro.odt");
  await enviar(page, "edital-pesado.pdf", Buffer.from(pdfAdulterado("objetos")), "application/pdf");
  await recusado("edital-pesado.pdf");

  // Páginas sem fim: a leitura só para no tempo máximo. Enquanto isso, o site atende.
  const envio = page.waitForRequest((r) => r.url().endsWith("/api/midia") && r.method() === "POST");
  await enviar(page, "edital-sem-fim.pdf", Buffer.from(pdfAdulterado("arvore")), "application/pdf");
  await envio;
  for (let vez = 0; vez < 5; vez++) expect((await request.get("/api/saude", { timeout: 2_000 })).ok()).toBe(true);
  await recusado("edital-sem-fim.pdf");
});

test("CA-US27.2 · arquivo em uso não pode ser excluído e mostra onde é usado", async ({ page }) => {
  await entrar(page, pessoas.com);
  await enviar(page, "frota-municipal.png", await imagem("png"), "image/png");
  await expect(cartao(page, "frota-municipal.png")).toBeVisible();

  // A notícia ainda não existe (#8): o uso entra direto na tabela, como o editor fará.
  const sql = postgres(ambienteE2E.DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`
      insert into midia_uso (midia_id, dono_tipo, dono_id)
      select id, 'noticia', ${randomUUID()} from midia where nome_arquivo = 'frota-municipal.png'`;
  } finally {
    await sql.end();
  }

  await page.reload();
  const card = cartao(page, "frota-municipal.png");
  await expect(card).toContainText("Usado em 1");
  await card.click();
  const detalhes = page.getByRole("complementary", { name: "Detalhes do arquivo" });
  await expect(detalhes).toContainText("Usado em");
  await expect(detalhes).toContainText("Notícia");
  await expect(detalhes).toContainText("Não é possível excluir: o arquivo está em uso em 1 conteúdo.");
  await expect(detalhes.getByRole("button", { name: "Excluir arquivo" })).toHaveCount(0);
});

test("Arrastar e soltar arquivos na Mídia usa a mesma fila do botão", async ({ page }) => {
  await entrar(page, pessoas.com);
  await expect(page.getByRole("heading", { name: "Mídia", level: 1 })).toBeVisible();
  const area = page.getByTestId("area-de-soltar");
  const camada = page.getByText("Solte os arquivos para enviar");

  // Texto ou link arrastado não mostra a camada.
  const link = await arrastado(page, { texto: "https://sintravc.org.br" });
  await area.dispatchEvent("dragenter", { dataTransfer: link });
  await expect(camada).toBeHidden();

  // Arquivo sobre a tela mostra a camada; ao sair, ela some.
  const jpg = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#f2b705" } }).jpeg().toBuffer();
  const sobre = await arrastado(page, { nome: "passeata-rodoviarios.jpg", tipo: "image/jpeg", buffer: jpg });
  await area.dispatchEvent("dragenter", { dataTransfer: sobre });
  await expect(camada).toBeVisible();
  await area.dispatchEvent("dragleave", { dataTransfer: sobre });
  await expect(camada).toBeHidden();

  // JPG solto entra na grade.
  await soltar(page, "passeata-rodoviarios.jpg", jpg, "image/jpeg");
  await expect(page.getByText("passeata-rodoviarios.jpg está na Mídia.")).toBeVisible();
  await expect(cartao(page, "passeata-rodoviarios.jpg")).toContainText("JPG · 800 × 600");

  // GIF solto é recusado com a mesma mensagem de formato.
  await soltar(page, "convite-festa.gif", await imagem("gif"), "image/gif");
  const erro = page.getByRole("alert").filter({ hasText: "convite-festa.gif" });
  await expect(erro).toContainText("Formato não aceito.");
  await expect(erro.getByRole("button", { name: "Tentar outro arquivo" })).toBeVisible();
});

test("E85 · o seletor “Mostrar” filtra por tipo e mantém a busca, e o Voltar mostra o filtro do endereço", async ({ page }) => {
  const nomes = ["filtro-e2e-foto.png", "filtro-e2e-edital.pdf", "filtro-e2e-ata.odt"];
  try {
    await entrar(page, pessoas.com);
    await enviar(page, nomes[0]!, await imagem("png"), "image/png");
    await enviar(page, nomes[1]!, await pdfComTexto(["Edital de convocação"]), "application/pdf");
    await enviar(page, nomes[2]!, odt(), "application/vnd.oasis.opendocument.text");
    for (const nome of nomes) await expect(cartao(page, nome)).toBeVisible();

    // A contagem de cada opção é a do banco.
    const [n] = await consultar((sql) => sql<{ todos: number; imagens: number; pdfs: number; documentos: number; sem_alt: number }[]>`
      select count(*)::int as todos,
             count(*) filter (where tipo = 'imagem')::int as imagens,
             count(*) filter (where tipo = 'pdf')::int as pdfs,
             count(*) filter (where tipo = 'documento')::int as documentos,
             count(*) filter (where tipo = 'imagem' and coalesce(btrim(alt), '') = '')::int as sem_alt
      from midia`);
    await expect(seletor(page)).toHaveValue("");
    await expect(seletor(page).locator("option")).toHaveText([
      `Todos os arquivos (${n!.todos})`,
      `Imagens (${n!.imagens})`,
      `PDFs (${n!.pdfs})`,
      `Documentos (${n!.documentos})`,
      `Sem texto alternativo (${n!.sem_alt})`,
    ]);

    // Busca e depois filtro: a busca fica, e só o tipo escolhido aparece.
    const busca = page.getByRole("searchbox", { name: "Buscar arquivo" });
    await busca.fill("filtro-e2e");
    await busca.press("Enter");
    await expect(page).toHaveURL(/busca=filtro-e2e/);
    await seletor(page).selectOption({ label: `Imagens (${n!.imagens})` });
    await expect(page).toHaveURL(/filtro=imagens/);
    await expect(page).toHaveURL(/busca=filtro-e2e/);
    await expect(cartao(page, nomes[0]!)).toBeVisible();
    await expect(cartao(page, nomes[1]!)).toHaveCount(0);
    await expect(busca).toHaveValue("filtro-e2e");

    // Com o detalhe aberto, trocar o filtro fecha o detalhe.
    await cartao(page, nomes[0]!).click();
    const detalhes = page.getByRole("complementary", { name: "Detalhes do arquivo" });
    await expect(detalhes).toBeVisible();
    await seletor(page).selectOption({ label: `PDFs (${n!.pdfs})` });
    await expect(page).toHaveURL(/filtro=pdfs/);
    await expect(page).not.toHaveURL(/arquivo=/);
    await expect(detalhes).toHaveCount(0);
    await expect(cartao(page, nomes[1]!)).toBeVisible();
    await expect(cartao(page, nomes[0]!)).toHaveCount(0);

    // Buscar de novo mantém o filtro escolhido.
    await busca.fill("filtro-e2e-ata");
    await busca.press("Enter");
    await expect(page).toHaveURL(/busca=filtro-e2e-ata/);
    await expect(seletor(page)).toHaveValue("pdfs");
    await expect(page.getByRole("heading", { name: "Nenhum arquivo encontrado" })).toBeVisible();

    // No teclado: a seta escolhe a próxima opção, e a lista muda.
    await seletor(page).focus();
    await page.keyboard.press("ArrowDown");
    await expect(page).toHaveURL(/filtro=documentos/);
    await expect(cartao(page, nomes[2]!)).toBeVisible();

    // O Voltar do navegador mostra no seletor o filtro do endereço.
    await page.goBack();
    await expect(page).toHaveURL(/filtro=pdfs/);
    await expect(seletor(page)).toHaveValue("pdfs");

    // Trocar volta para a página 1; “Todos os arquivos” sai do endereço.
    await page.goto("/painel/midia?filtro=imagens&busca=filtro-e2e&pagina=2");
    await seletor(page).selectOption({ label: `Todos os arquivos (${n!.todos})` });
    await expect(page).toHaveURL(/\/painel\/midia\?busca=filtro-e2e$/);
    for (const nome of nomes) await expect(cartao(page, nome)).toBeVisible();

    // O endereço dos avisos e da Visão geral continua valendo.
    await page.goto("/painel/midia?filtro=sem_alt");
    await expect(seletor(page)).toHaveValue("sem_alt");
    await expect(cartao(page, nomes[0]!)).toBeVisible();
    await expect(cartao(page, nomes[1]!)).toHaveCount(0);
  } finally {
    await consultar((sql) => sql`delete from midia where nome_arquivo in ${sql(nomes)} returning id`);
  }
});

test("O Atendimento não entra na Mídia, nem pelo endereço direto (403)", async ({ page }) => {
  await entrar(page, pessoas.atd, "/painel");
  await expect(page.getByRole("navigation", { name: "Menu do painel" })).toBeVisible();
  const resposta = await page.goto("/painel/midia");
  expect(resposta?.status()).toBe(403);
});

// #59: nos detalhes, o “Fechar”, os links de “Usado em” e o “Excluir arquivo” têm a área de toque mínima.
// Os arquivos são logos de parceiros de teste (com uso e sem uso), apagados no fim.
test.describe("Detalhes do arquivo no toque (#59)", { tag: "@responsivo" }, () => {
  test.beforeEach(prepararBeneficios);
  test.afterEach(limparBeneficios);

  test("Fechar, Usado em e Excluir com a área de toque mínima", async ({ page, hasTouch }) => {
    test.skip(!hasTouch, "Mede o toque.");
    await parceiroNoBanco({ nome: "Toque em uso e2e" });
    await parceiroNoBanco({ nome: "Toque sem uso e2e" });
    const [emUso, semUso] = await consultar((sql) => sql<{ id: string }[]>`
      select id from midia where nome_arquivo in ('logo-e2e-Toque em uso e2e.png', 'logo-e2e-Toque sem uso e2e.png') order by nome_arquivo`);
    await consultar((sql) => sql`delete from midia_uso where midia_id = ${semUso!.id} returning midia_id`);

    await entrarComo(page, pessoas.com, `/painel/midia?arquivo=${emUso!.id}`, { toque: true });
    const detalhes = page.getByRole("complementary", { name: "Detalhes do arquivo" });
    await expect(detalhes.getByRole("link", { name: "Parceiro · Toque em uso e2e" })).toBeVisible();
    await semAnimacao(page);
    const medir = () => page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: "aside[aria-labelledby=titulo-detalhes]" });
    expect((await medir()).map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);

    await page.goto(`/painel/midia?arquivo=${semUso!.id}`);
    await expect(detalhes.getByRole("button", { name: "Excluir arquivo" })).toBeVisible();
    await semAnimacao(page);
    expect((await medir()).map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
  });
});

test.describe("Seletor da Mídia no toque (E85)", { tag: "@responsivo" }, () => {
  test("“Mostrar” tem a área de toque mínima, cabe na tela e filtra", async ({ page, hasTouch }) => {
    test.skip(!hasTouch, "Mede o toque.");
    await entrarComo(page, pessoas.com, "/painel/midia", { toque: true });
    await expect(seletor(page)).toBeVisible();
    await semAnimacao(page);
    const pequenos = await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: "label:has(> select[name=filtro])" });
    expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    await semRolagemLateral(page);

    // Celular e tablet em pé: à mostra, na largura da busca e acima dela. Com o menu lateral: na mesma linha (E85).
    const filtro = (await page.locator("label:has(> select[name=filtro])").boundingBox())!;
    const busca = (await page.locator("label:has(> input[name=busca])").boundingBox())!;
    if (telaEstreita(page)) {
      expect(Math.abs(filtro.width - busca.width)).toBeLessThanOrEqual(TOLERANCIA.arredondamento);
      expect(filtro.y + filtro.height).toBeLessThanOrEqual(busca.y);
    } else {
      expect(Math.abs(filtro.y - busca.y)).toBeLessThanOrEqual(TOLERANCIA.mesmaLinha);
      expect(filtro.x + filtro.width).toBeLessThan(busca.x);
    }

    await seletor(page).selectOption("pdfs");
    await expect(page).toHaveURL(/filtro=pdfs/);
    await expect(seletor(page)).toHaveValue("pdfs");
  });
});
