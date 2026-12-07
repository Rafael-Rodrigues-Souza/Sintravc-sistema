import { describe, expect, it } from "vitest";

import { ehAreaDoSiteNovo, ehCaminhoInterno, normalizarCaminho } from "./origem";

/** O que o proxy recebe: o caminho e a consulta como o navegador pede (já codificados). */
function pedidoDoNavegador(endereco: string) {
  const url = new URL(endereco, "https://sintravc.org.br");
  return normalizarCaminho(url.pathname + url.search);
}

describe("normalizarCaminho (E75)", () => {
  it("fica com o caminho e a consulta, sem domínio e sem a barra do fim", () => {
    expect(normalizarCaminho("https://www.sintravc.org.br/noticias/2023/05/greve/")).toBe("/noticias/2023/05/greve");
    expect(normalizarCaminho("sintravc.org.br/contato.html")).toBe("/contato.html");
    expect(normalizarCaminho("/?p=123")).toBe("/?p=123");
    expect(normalizarCaminho("/index.php/noticia?id=7&x=1")).toBe("/index.php/noticia?id=7&x=1");
    expect(normalizarCaminho("/")).toBe("/");
  });

  it("mantém maiúsculas e minúsculas", () => {
    expect(normalizarCaminho("/Noticias/Greve")).toBe("/Noticias/Greve");
  });

  it("vazio não é endereço", () => {
    expect(normalizarCaminho("   ")).toBeNull();
  });

  it("a consulta com acento também bate, em qualquer caixa do código (%c3 e %C3)", () => {
    expect(normalizarCaminho("/?busca=ação")).toBe(pedidoDoNavegador("/?busca=ação"));
    expect(normalizarCaminho("/?busca=a%c3%a7%c3%a3o")).toBe(pedidoDoNavegador("/?busca=ação"));
  });

  it("a origem com acento, importada como texto, é a mesma que o navegador pede", () => {
    const importada = normalizarCaminho("/notícias/ação-do-sindicato/");
    expect(importada).toBe(pedidoDoNavegador("/notícias/ação-do-sindicato"));
    expect(importada).toBe(normalizarCaminho("/not%c3%adcias/a%c3%a7%c3%a3o-do-sindicato"));
  });
});

describe("ehCaminhoInterno (E75)", () => {
  it("só aceita caminho deste site", () => {
    expect(ehCaminhoInterno("/noticias/greve")).toBe(true);
    expect(ehCaminhoInterno("//outro.com/x")).toBe(false);
    expect(ehCaminhoInterno("/\\outro.com")).toBe(false);
    expect(ehCaminhoInterno("https://sintravc.org.br/x")).toBe(false);
    expect(ehCaminhoInterno("noticias")).toBe(false);
  });
});

describe("ehAreaDoSiteNovo (E75)", () => {
  it("Home, painel, API e arquivos do Next são do site novo", () => {
    for (const origem of ["/", "/painel", "/painel/entrar", "/api/saude", "/_next/static/x.js"]) {
      expect(ehAreaDoSiteNovo(origem)).toBe(true);
    }
    expect(ehAreaDoSiteNovo("/?p=123")).toBe(false);
    expect(ehAreaDoSiteNovo("/painel-antigo")).toBe(false);
    expect(ehAreaDoSiteNovo("/noticias/greve")).toBe(false);
  });
});
