import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { ambienteE2E } from "../playwright.config";
import { consultar } from "./banco";
import { publicarNoticiaPelaTela } from "./noticias";
import { entrarComo, pessoas } from "./responsivo";

// SEO e URLs antigas (RNF08, B2, P2, P4, D7, E75): o mapa do site, a prévia do link de cada página,
// o endereço do site antigo que leva à notícia nova (importado pelo script, como na troca do site)
// e a homologação fora do Google.

/** As origens que este spec grava começam assim, para apagar no fim. */
const PREFIXO = "/e2e-seo-antigo";

test.afterAll(async () => {
  await consultar((sql) => sql`delete from redirecionamento_url where origem like ${`${PREFIXO}%`} returning origem`);
});

async function slugDaManchete(manchete: string) {
  const [linha] = await consultar((sql) => sql<{ slug: string }[]>`select slug from conteudo where titulo = ${manchete} order by id desc limit 1`);
  return linha!.slug;
}

async function conferirPrevia(page: Page, url: string) {
  const resposta = await page.goto(url);
  expect(resposta?.status(), url).toBe(200);
  expect(await page.title(), url).not.toBe("");
  for (const seletor of ['meta[name="description"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[property="og:image"]']) {
    await expect(page.locator(seletor), `${seletor} em ${url}`).toHaveAttribute("content", /\S/);
  }
}

/** Roda o script da troca do site com um CSV, no banco do e2e. */
function importar(csv: string) {
  const arquivo = path.join(mkdtempSync(path.join(tmpdir(), "sintravc-d7-")), "urls-antigas.csv");
  writeFileSync(arquivo, csv);
  return execFileSync("pnpm", ["-s", "importar-redirecionamentos", arquivo], {
    env: { ...process.env, ...ambienteE2E },
    encoding: "utf8",
    shell: process.platform === "win32",
  });
}

test("o mapa do site lista as páginas fixas e a notícia publicada, e cada uma tem título, descrição e prévia do link", async ({ page, baseURL }) => {
  const manchete = `Notícia no mapa do site (${Date.now()})`;
  await entrarComo(page, pessoas.com, "/painel");
  await publicarNoticiaPelaTela(page, manchete, { linhaFina: "A linha fina vira a descrição da prévia." });
  const slug = await slugDaManchete(manchete);

  const xml = await (await page.request.get("/sitemap.xml")).text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
  const fixas = ["", "/noticias", "/comunicados", "/sindicato/instituicao", "/sindicato/diretoria", "/sindicato/beneficios", "/documentos/editais", "/documentos/acordos-coletivos", "/radio-chofer", "/contato", "/politica-de-privacidade", "/termos-de-uso"].map((c) => `${baseURL}${c}`);
  const daNoticia = `${baseURL}/noticias/${slug}`;
  expect(urls).toEqual(expect.arrayContaining([...fixas, daNoticia]));
  expect(urls.some((u) => u.includes("/painel"))).toBe(false);

  for (const url of [...fixas, daNoticia]) await conferirPrevia(page, url);
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", "A linha fina vira a descrição da prévia.");
});

test("quem abre um endereço do site antigo cai na notícia nova; sem destino, na página 404", async ({ page, request }) => {
  const manchete = `Greve suspensa pelo acordo (${Date.now()})`;
  await entrarComo(page, pessoas.com, "/painel");
  await publicarNoticiaPelaTela(page, manchete);
  const slug = await slugDaManchete(manchete);
  const n = Date.now();
  const antigaHtml = `${PREFIXO}/2023/05/greve-${n}.html`;
  const antigaComAcento = `${PREFIXO}/notícias/ação-${n}/`;

  const saida = importar(
    ["endereço antigo;destino", `https://sintravc.org.br${antigaHtml};/noticias/${slug}`, `${antigaComAcento};/noticias/${slug}`, `${PREFIXO}/sem-destino-${n}.html;`, `/painel;/contato`].join("\n"),
  );
  expect(saida).toContain("2 redirecionamento(s) gravado(s).");
  expect(saida).toMatch(/Sem destino[\s\S]*sem-destino/);
  expect(saida).toMatch(/Recusadas[\s\S]*\/painel \(o endereço antigo fica numa área reservada do site novo/);

  // O navegador recebe 301 e o endereço novo.
  const primeira = await request.get(antigaHtml, { maxRedirects: 0 });
  expect(primeira.status()).toBe(301);
  expect(primeira.headers().location).toMatch(new RegExp(`/noticias/${slug}$`));

  // Quem digita o endereço antigo vê a notícia, no endereço novo.
  await page.goto(antigaHtml);
  await expect(page).toHaveURL(new RegExp(`/noticias/${slug}$`));
  await expect(page.getByRole("heading", { level: 1, name: manchete })).toBeVisible();

  await page.goto(antigaComAcento);
  await expect(page).toHaveURL(new RegExp(`/noticias/${slug}$`));

  // Com a barra do fim, um salto só, direto ao destino (sem o 308 do Next antes).
  const comBarra = await request.get(`${antigaHtml}/`, { maxRedirects: 0 });
  expect(comBarra.status()).toBe(301);
  expect(comBarra.headers().location).toMatch(new RegExp(`/noticias/${slug}$`));

  // Sem destino: a 404 do site.
  const semDestino = await page.goto(`${PREFIXO}/sem-destino-${n}.html`);
  expect(semDestino?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();

  // O painel não foi redirecionado.
  await page.goto("/painel");
  await expect(page).toHaveURL(/\/painel/);
});

test("a página 404 tem título, descrição e prévia do link, e fica fora do Google", async ({ page }) => {
  for (const endereco of ["/pagina-que-nao-existe-e2e", "/noticias/noticia-que-nao-existe-e2e", "/documentos/editais/edital-que-nao-existe-e2e"]) {
    const resposta = await page.goto(endereco);
    expect(resposta?.status(), endereco).toBe(404);
    await expect(page).toHaveTitle("Página não encontrada · SINTRAVC");
    for (const seletor of ['meta[name="description"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[property="og:image"]']) {
      await expect(page.locator(seletor), `${seletor} em ${endereco}`).toHaveAttribute("content", /\S/);
    }
    // O próprio Next põe o noindex na 404: uma tag só, sem repetir.
    await expect(page.locator('meta[name="robots"]'), endereco).toHaveCount(1);
    await expect(page.locator('meta[name="robots"]'), endereco).toHaveAttribute("content", /noindex/);
  }
});

test("fora da produção (sem INDEXAR_SITE), o robots.txt bloqueia tudo e as páginas saem com noindex", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(await robots.text()).toMatch(/User-Agent: \*\s+Disallow: \//i);

  const home = await request.get("/");
  expect(home.headers()["x-robots-tag"]).toBe("noindex, nofollow");
});
