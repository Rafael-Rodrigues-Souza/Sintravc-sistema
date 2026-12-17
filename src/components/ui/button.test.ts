import { globSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Button, buttonVariants } from "@/components/ui/button";

// Conferência com o Botão 2.0 do Figma (31:601): cada estilo usa os tokens certos.
describe("Botão 2.0", () => {
  it("tem 48 px de altura e cantos arredondados em todas as variantes", () => {
    for (const variant of ["primario", "secundario", "sobre-escuro", "marinho", "perigo"] as const) {
      const classes = buttonVariants({ variant });
      expect(classes).toContain("h-12");
      expect(classes).toContain("rounded-full");
      expect(classes).toContain("texto-botao");
    }
  });

  it.each([
    ["primario", ["bg-destaque-amarelo", "text-destaque-amarelo-texto"]],
    ["secundario", ["border-borda-forte", "text-texto-primario", "border-[1.5px]"]],
    ["sobre-escuro", ["bg-sobre-escuro-superficie", "border-sobre-escuro-borda", "text-texto-invertido"]],
    ["marinho", ["bg-destaque-marinho-fixo", "text-texto-invertido"]],
    ["perigo", ["bg-destaque-vermelho", "text-texto-invertido"]],
  ] as const)("variante %s usa os tokens do Figma", (variant, esperadas) => {
    const classes = buttonVariants({ variant }).split(" ");
    for (const classe of esperadas) expect(classes).toContain(classe);
  });

  it("usa o primário quando nenhuma variante é informada", () => {
    expect(buttonVariants()).toContain("bg-destaque-amarelo");
  });

  it("carregando avisa o leitor de tela, gira o ícone e mantém o nome; sem ele, nada muda (E83)", () => {
    const parado = renderToStaticMarkup(createElement(Button, null, "Salvar"));
    expect(parado).not.toMatch(/ aria-busy=|<svg/);
    const girando = renderToStaticMarkup(createElement(Button, { carregando: true }, "Salvar"));
    expect(girando).toContain('aria-busy="true"');
    expect(girando).toMatch(/<svg[^>]*data-girando[^>]*>.*<\/svg>Salvar<\/button>/);
  });
});

/** As tags `<Button …>` do arquivo com o que vem dentro: a tag de abertura termina no `>` fora de chaves e de aspas. */
function botoesDoArquivo(codigo: string) {
  const botoes: { abertura: string; corpo: string; linha: number }[] = [];
  for (let inicio = codigo.indexOf("<Button"); inicio >= 0; inicio = codigo.indexOf("<Button", inicio + 1)) {
    let fim = inicio;
    for (let chaves = 0, aspas = ""; fim < codigo.length; fim++) {
      const c = codigo[fim];
      if (aspas) aspas = c === aspas ? "" : aspas;
      else if (c === '"' || c === "'" || c === "`") aspas = c;
      else if (c === "{") chaves++;
      else if (c === "}") chaves--;
      else if (c === ">" && chaves === 0) break;
    }
    const fecha = codigo.indexOf("</Button>", fim);
    botoes.push({ abertura: codigo.slice(inicio, fim), corpo: codigo.slice(fim, fecha), linha: codigo.slice(0, inicio).split("\n").length });
  }
  return botoes;
}

// #126: o botão com rótulo de espera (“Salvando…”, “Aguarde…”) gira o ícone e avisa o leitor de tela com o mesmo estado.
const ROTULO_DE_ESPERA = /"(Aguarde|[A-ZÀ-Ú][a-zà-ú]+(ando|endo|indo))…"|textos\.enviando/;

describe("Botão com a ação em andamento (#126)", () => {
  it("todo botão com rótulo de espera liga o carregando", () => {
    const semCarregando = globSync("src/**/*.tsx").flatMap((arquivo) =>
      botoesDoArquivo(readFileSync(arquivo, "utf8"))
        .filter((b) => ROTULO_DE_ESPERA.test(b.corpo) && !b.abertura.includes("carregando="))
        .map((b) => `${arquivo.replaceAll("\\", "/")}:${b.linha}`),
    );
    expect(semCarregando).toEqual([]);
  });
});
