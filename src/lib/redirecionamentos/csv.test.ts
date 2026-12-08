import { describe, expect, it } from "vitest";

import { lerCsv } from "./csv";

describe("lerCsv (D7, E75)", () => {
  it("lê vírgula ou ponto e vírgula, pula BOM, cabeçalho e linhas vazias, e guarda o número da linha", () => {
    const texto = "﻿origem;destino\r\n/antiga.html;/noticias/nova\n\nhttps://sintravc.org.br/?p=7, /contato\n/sem-destino;\n";
    expect(lerCsv(texto)).toEqual({
      linhas: [
        { linha: 2, origem: "/antiga.html", destino: "/noticias/nova" },
        { linha: 4, origem: "https://sintravc.org.br/?p=7", destino: "/contato" },
        { linha: 5, origem: "/sem-destino", destino: "" },
      ],
      erros: [],
    });
  });

  it("recusa a linha com aspas ou com colunas a mais", () => {
    expect(lerCsv('/a;/b\n"/c";"/d"\n/e;/f;/g').erros).toEqual([
      { linha: 2, motivo: "tem aspas; salve o arquivo sem aspas" },
      { linha: 3, motivo: "tem mais de duas colunas" },
    ]);
  });
});
