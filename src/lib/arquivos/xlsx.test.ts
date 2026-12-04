import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { escaparXml, gerarXlsx, letraDaColuna } from "./xlsx";

describe("planilha .xlsx (E69)", () => {
  it("letra da coluna", () => {
    expect([0, 25, 26, 27, 51, 52, 701, 702].map(letraDaColuna)).toEqual(["A", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"]);
  });

  it("escapa o XML e tira os caracteres de controle", () => {
    expect(escaparXml(`A & B <c> "d" 'e'\u0001`)).toBe("A &amp; B &lt;c&gt; &quot;d&quot; &apos;e&apos;");
  });

  it("monta as partes, uma aba por seção, texto inline e número como número", () => {
    const arquivo = unzipSync(
      gerarXlsx([
        { nome: "Resumo por serviço", linhas: [["Serviço", "Realizados"], ["Salão & Cia <1>", 12]] },
        { nome: "Lista: realizados [todos]", linhas: [["Pessoa"], ["Conceição"]] },
      ]),
    );
    expect(Object.keys(arquivo).sort()).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/_rels/workbook.xml.rels",
      "xl/styles.xml",
      "xl/workbook.xml",
      "xl/worksheets/sheet1.xml",
      "xl/worksheets/sheet2.xml",
    ]);
    const livro = strFromU8(arquivo["xl/workbook.xml"]!);
    expect(livro).toContain('name="Resumo por serviço"');
    expect(livro).toContain('name="Lista  realizados  todos"');
    const aba = strFromU8(arquivo["xl/worksheets/sheet1.xml"]!);
    expect(aba).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">Salão &amp; Cia &lt;1&gt;</t></is></c>');
    expect(aba).toContain('<c r="B2"><v>12</v></c>');
    expect(aba).toContain('<c r="A1" s="1" t="inlineStr">');
    expect(strFromU8(arquivo["xl/worksheets/sheet2.xml"]!)).toContain("Conceição");
  });

  it("nomes de aba longos ou repetidos viram nomes válidos e únicos", () => {
    const livro = strFromU8(unzipSync(gerarXlsx([{ nome: "x".repeat(40), linhas: [] }, { nome: "x".repeat(40), linhas: [] }]))["xl/workbook.xml"]!);
    expect(livro).toContain(`name="${"x".repeat(31)}"`);
    expect(livro).toContain(`name="${"x".repeat(29)} 2"`);
  });
});
