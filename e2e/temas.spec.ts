import { expect, test, type Page } from "@playwright/test";

import { entrarComoAdm, semRolagemLateral } from "./responsivo";

/**
 * Claro e escuro têm a mesma estrutura (E83): trocar o tema muda só as cores. Mede a posição e o tamanho de
 * tudo que aparece na tela, troca o tema e mede de novo. O que existe num tema só (a logo e o ícone de sol
 * ou lua) fica de fora, mas nada em volta pode andar.
 */
const SITE = [
  "/",
  "/noticias",
  "/comunicados",
  "/contato",
  "/documentos",
  "/documentos/acordos-coletivos",
  "/documentos/editais",
  "/radio-chofer",
  "/sindicato/beneficios",
  "/sindicato/diretoria",
  "/sindicato/instituicao",
  "/politica-de-privacidade",
  "/termos-de-uso",
  "/painel/entrar",
];
const PAINEL = [
  "/painel",
  "/painel/agenda",
  "/painel/atividade",
  "/painel/beneficios",
  "/painel/comunicados",
  "/painel/configuracoes",
  "/painel/conteudos",
  "/painel/equipe",
  "/painel/midia",
  "/painel/pagina-inicial",
  "/painel/radio",
  "/painel/servicos",
];

async function oQueAnda(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const parado = document.createElement("style");
    parado.textContent = "*, *::before, *::after { transition: none !important; animation: none !important; }";
    document.head.append(parado);
    const raiz = document.documentElement;
    const estavaEscuro = raiz.classList.contains("dark");
    const tudo = [...document.body.querySelectorAll<HTMLElement>("*:not(script, style)")];
    const medir = (escuro: boolean) => {
      raiz.classList.toggle("dark", escuro);
      return tudo.map((e) => e.getBoundingClientRect());
    };
    const claro = medir(false);
    const escuro = medir(true);
    raiz.classList.toggle("dark", estavaEscuro);
    parado.remove();
    return tudo.flatMap((e, i) => {
      const [a, b] = [claro[i]!, escuro[i]!];
      // O marcador do botão de tema muda de lado de propósito.
      if (!a.width || !b.width || e.dataset.temaParte === "marcador") return [];
      const andou = (["x", "y", "width", "height"] as const).filter((k) => Math.abs(a[k] - b[k]) > 0.5);
      return andou.length ? [`${e.tagName.toLowerCase()} “${(e.textContent ?? "").trim().slice(0, 30)}”: ${andou.map((k) => `${k} ${a[k]} → ${b[k]}`).join(", ")}`] : [];
    });
  });
}

async function conferir(page: Page, enderecos: string[]) {
  for (const endereco of enderecos) {
    await page.goto(endereco);
    expect.soft(await oQueAnda(page), endereco).toEqual([]);
    await semRolagemLateral(page);
  }
}

test("site: claro e escuro têm a mesma estrutura, com o aviso de cookies aberto @responsivo", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Aviso de cookies" })).toBeVisible();
  await conferir(page, SITE);
});

test("painel: claro e escuro têm a mesma estrutura @responsivo", async ({ page, hasTouch }) => {
  test.setTimeout(120_000);
  await entrarComoAdm(page, "/painel", { toque: hasTouch });
  await conferir(page, PAINEL);
});
