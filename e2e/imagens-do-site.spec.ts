import { expect, test, type Locator, type Page } from "@playwright/test";

import { LARGURAS_DAS_VARIANTES } from "../src/lib/midia/preparar";

import { consultar } from "./banco";
import { publicarNoticiaPelaTela } from "./noticias";
import { apagarNoticiaComCapa, limparHome } from "./pagina-inicial";
import { entrarComo, pessoas } from "./responsivo";

/**
 * Peso das imagens no site (#77, E71). A Comunicação publica pela tela uma notícia com capa em PNG
 * de 2400 px, que vai para o carrossel da Home. O visitante baixa a cópia WebP do tamanho mostrado,
 * e nunca o PNG original; o texto alternativo e o corte continuam como antes. A foto do corpo só baixa perto
 * de aparecer e chega com as medidas da Mídia, sem cortar nem esticar (#101, E87).
 */

const ALT = "Ônibus novos na garagem, foto de teste";
const ALT_CORPO = "Motoristas na troca de turno, foto de teste";

/** O que o navegador baixou de uma imagem: o endereço escolhido, as larguras e o enquadramento. */
async function baixada(img: Locator) {
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  const dados = await img.evaluate((i: HTMLImageElement) => ({
    src: i.currentSrc,
    mostrada: i.getBoundingClientRect().width * window.devicePixelRatio,
    janela: window.innerWidth * window.devicePixelRatio,
    corte: getComputedStyle(i).objectFit,
  }));
  // A largura da cópia vem do endereço (`-960.webp`): o naturalWidth de um srcset já vem dividido pela densidade.
  return { ...dados, largura: Number(/-(\d+)\.webp$/.exec(dados.src)?.[1] ?? 0) };
}

/** Os PNG pedidos ao armazenamento: o original da capa não pode ir ao visitante (só à prévia do link). */
function pngsPedidos(page: Page) {
  const pedidos: string[] = [];
  page.on("request", (r) => {
    if (/\/midia\/.+\.png$/.test(r.url())) pedidos.push(r.url());
  });
  return pedidos;
}

test.describe("Imagens leves no site", { tag: "@responsivo" }, () => {
  let titulo: string;

  test.beforeAll(async ({ browser, baseURL }, testInfo) => {
    testInfo.setTimeout(120_000);
    titulo = `Frota e2e ${testInfo.project.name} ${Date.now()}`;
    const contexto = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } });
    const page = await contexto.newPage();
    try {
      await entrarComo(page, pessoas.com, "/painel");
      const id = await publicarNoticiaPelaTela(page, titulo, { capa: ALT, capaLargura: 2400, fotoNoCorpo: ALT_CORPO });
      await limparHome();
      await consultar((sql) => sql`delete from destaque_home where versao = 'publicado' returning id`);
      await consultar((sql) => sql`insert into destaque_home (versao, posicao, item_tipo, item_id) values ('publicado', 1, 'noticia', ${id}) returning id`);
    } finally {
      await contexto.close();
    }
  });

  test.afterAll(async () => {
    await limparHome();
    await apagarNoticiaComCapa(titulo);
  });

  test("carrossel e capas baixam a cópia WebP do tamanho mostrado, com o mesmo alt e corte", async ({ page }) => {
    const pngs = pngsPedidos(page);

    await page.goto("/");
    const slide = page.getByTestId("slide-home").getByRole("img", { name: ALT });
    const carrossel = await baixada(slide);
    // O carrossel usa sizes="100vw": a menor cópia que cobre a janela, nunca maior que isso.
    const esperada = LARGURAS_DAS_VARIANTES.find((l) => l >= carrossel.janela) ?? LARGURAS_DAS_VARIANTES.at(-1);
    expect(carrossel.largura).toBe(esperada);
    expect(carrossel.corte).toBe("cover");

    await page.goto("/noticias");
    const capa = await baixada(page.getByRole("img", { name: ALT }).first());
    expect(capa.largura).toBeGreaterThanOrEqual(Math.min(capa.mostrada, 2400) - 1);
    expect(capa.corte).toBe("cover");

    await page.getByRole("link", { name: titulo }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
    const aberta = await baixada(page.getByRole("img", { name: ALT }));
    expect(aberta.largura).toBeGreaterThanOrEqual(Math.min(aberta.mostrada, 2400) - 1);
    expect(aberta.corte).toBe("cover");
    // A prévia do link (Open Graph) continua com o arquivo enviado, que todo leitor de link abre.
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/midia\/.+\.png$/);

    expect(pngs).toEqual([]);
  });

  test("a foto do corpo só baixa perto de aparecer e guarda o espaço na proporção da Mídia", async ({ page }) => {
    const pedidas: string[] = [];
    page.on("request", (r) => {
      if (/\/midia\/.+\.webp$/.test(r.url())) pedidas.push(r.url());
    });
    await page.goto("/noticias");
    await page.getByRole("link", { name: titulo }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
    const foto = page.getByRole("img", { name: ALT_CORPO });
    await expect(foto).toHaveAttribute("loading", "lazy");
    await expect(foto).toHaveAttribute("width", "2400");
    await expect(foto).toHaveAttribute("height", "1600");
    // Antes de chegar, o espaço já tem a proporção da foto: o texto não pula quando ela carrega.
    const caixa = await foto.boundingBox();
    expect(caixa!.height / caixa!.width).toBeCloseTo(1600 / 2400, 2);
    // Com a página carregada (a foto preguiçosa não segura o load), nenhuma cópia dela foi pedida. As cópias têm o
    // nome do arquivo com a largura no fim.
    await page.waitForLoadState("load");
    const base = (await foto.getAttribute("src"))!.replace(/(-\d+)?\.\w+$/, "");
    expect(pedidas.filter((u) => u.startsWith(base))).toEqual([]);

    await foto.scrollIntoViewIfNeeded();
    const chegou = await baixada(foto);
    expect(chegou.largura).toBeGreaterThanOrEqual(Math.min(chegou.mostrada, 2400) - 1);
    // Chegou inteira: a mesma proporção, sem corte nem achatamento.
    const depois = await foto.boundingBox();
    expect(depois!.height / depois!.width).toBeCloseTo(1600 / 2400, 2);
  });
});
