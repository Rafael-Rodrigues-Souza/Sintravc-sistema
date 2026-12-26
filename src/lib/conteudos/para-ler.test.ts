import { describe, expect, it } from "vitest";

import { noticiaVazia, type DadosNoticia } from "./dados";
import { noticiaParaLer } from "./para-ler";

const ESCONDIDO = "00000000-0000-4000-8000-000000000001";
const VISIVEL = "00000000-0000-4000-8000-000000000002";

const dados: DadosNoticia = {
  ...noticiaVazia(),
  links: [
    { tipo: "anexo", titulo: "Pauta", url: null, midiaId: VISIVEL, visivel: true },
    { tipo: "anexo", titulo: "", url: null, midiaId: ESCONDIDO, visivel: true },
  ],
};
const extras = { categoria: null, publicadoEm: null, atualizadoEm: null, enderecoDe: new Map([[VISIVEL, "https://arquivos.teste/pauta.pdf"]]) };

describe("noticiaParaLer: anexo sem endereço (E96)", () => {
  it("sem a opção (site público), o anexo sem endereço sai da lista, como antes", () => {
    expect(noticiaParaLer(dados, extras).links).toEqual([{ tipo: "anexo", titulo: "Pauta", href: "https://arquivos.teste/pauta.pdf" }]);
  });

  it("com a opção (prévia), fica sem endereço e, sem título, com o nome do arquivo", () => {
    const links = noticiaParaLer(dados, { ...extras, anexosSemEndereco: new Map([[ESCONDIDO, "edital-012.pdf"]]) }).links;
    expect(links).toEqual([
      { tipo: "anexo", titulo: "Pauta", href: "https://arquivos.teste/pauta.pdf" },
      { tipo: "anexo", titulo: "edital-012.pdf", href: "" },
    ]);
  });
});
