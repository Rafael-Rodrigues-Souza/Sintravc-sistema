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

/** Os blocos JSON-LD da página, já lidos. */
async function dadosEstruturados(page: Page) {
  const textos = await page.locator('script[type="application/ld+json"]').allTextContents();
  return textos.map((t) => JSON.parse(t) as Record<string, unknown>);
}

test("dados estruturados: a organização em todo o site e o NewsArticle na notícia publicada pela tela (#112)", async ({ page, baseURL }) => {
  await page.goto("/contato");
  const [organizacao] = await dadosEstruturados(page);
  // Só o que a ConfigSite do seed confirma: o mesmo telefone e endereço que o Contato mostra (RN43).
  expect(organizacao).toMatchObject({ "@type": "Organization", alternateName: "SINTRAVC", url: baseURL, telephone: "+557734234959" });
  await expect(page.getByRole("main")).toContainText((organizacao!.address as { streetAddress: string }).streetAddress);

  const manchete = `Notícia com dados estruturados (${Date.now()})`;
  await entrarComo(page, pessoas.com, "/painel");
  await publicarNoticiaPelaTela(page, manchete);
  await page.goto(`/noticias/${await slugDaManchete(manchete)}`);
  const artigo = (await dadosEstruturados(page)).find((d) => d["@type"] === "NewsArticle");
  expect(artigo).toMatchObject({ headline: manchete, image: [`${baseURL}/site/compartilhar.png`], publisher: { name: expect.stringContaining("SINTRAVC") } });
  expect(Date.parse(artigo!.datePublished as string)).not.toBeNaN();
});

test("cor da barra do navegador no tema claro e no escuro (#112)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('meta[name="theme-color"][media="(prefers-color-scheme: light)"]')).toHaveAttribute("content", "#ffffff");
  await expect(page.locator('meta[name="theme-color"][media="(prefers-color-scheme: dark)"]')).toHaveAttribute("content", "#070f1e");
});

test("cada página do site tem um H1 e os títulos não pulam nível (#112)", async ({ page }) => {
  const paginas = ["/", "/noticias", "/comunicados", "/documentos/editais", "/documentos/acordos-coletivos", "/radio-chofer", "/contato", "/sindicato/instituicao", "/sindicato/diretoria", "/sindicato/beneficios", "/politica-de-privacidade", "/termos-de-uso", "/pagina-que-nao-existe"];
  for (const caminho of paginas) {
    await page.goto(caminho);
    const niveis = await page.locator("h1, h2, h3, h4, h5, h6").evaluateAll((hs) => hs.map((h) => Number(h.tagName[1])));
    expect(niveis.filter((n) => n === 1), `${caminho}: um H1`).toHaveLength(1);
    expect(niveis[0], `${caminho}: começa no H1`).toBe(1);
    const pulos = niveis.flatMap((n, i) => (i > 0 && n > niveis[i - 1]! + 1 ? [`h${niveis[i - 1]} → h${n}`] : []));
    expect(pulos, `${caminho}: títulos em ordem`).toEqual([]);
  }
});
