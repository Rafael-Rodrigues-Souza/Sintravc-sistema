import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import ErroNoPainel from "./error";

/**
 * 500 do painel (#63). Sem e2e, como a 500 do site (conteudo-500.test.ts): provocar o erro no servidor
 * do e2e exigiria uma rota de teste no código de produção.
 */
describe("500 do painel", () => {
  it("“Tentar de novo” e o estado do E23, sem o WhatsApp nem o texto do site", () => {
    const html = renderToStaticMarkup(createElement(ErroNoPainel, { error: new Error("falhou"), reset: () => {} }));
    expect(html).toContain("Erro 500");
    expect(html).toContain("<h1");
    expect(html).toContain("Tentar de novo");
    expect(html).not.toContain("wa.me");
    expect(html).not.toContain("O site está fora do ar");
  });
});
