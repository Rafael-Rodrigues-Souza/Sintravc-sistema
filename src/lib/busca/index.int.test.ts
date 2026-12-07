import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import { pessoaDaEquipe } from "@/testes/equipe";
import { conteudoGravado, criadosDaVisaoGeral, imagemGravada } from "@/testes/visao-geral";

import { buscarNoPainel } from ".";

const criados = criadosDaVisaoGeral();
afterAll(() => criados.apagar());

describe("Busca global do painel (RF33, E74)", () => {
  it("acha conteúdos e arquivos sem diferença de acento, com o link de cada um", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const marca = randomUUID().slice(0, 6);
    const noticia = await conteudoGravado(criados, adm, { tipo: "noticia", titulo: `Assembleia de reajuste ${marca}` });
    const foto = await imagemGravada(criados, adm, `Assembleia de reajuste ${marca}`);

    const comMarca = await buscarNoPainel(`ASSEMBLÉIA de reajuste ${marca}`, { quem: adm });
    expect(comMarca).toEqual([
      { grupo: "Conteúdos", itens: [{ id: noticia.id, rotulo: noticia.titulo, detalhe: "Notícia · Rascunho", href: `/painel/conteudos/noticia/${noticia.id}` }] },
      { grupo: "Arquivos", itens: [{ id: foto, rotulo: "foto.png", detalhe: "Imagem", href: `/painel/midia?arquivo=${foto}` }] },
    ]);
  });

  it("acha categorias para quem as vê e nada com menos de 2 letras", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const grupos = await buscarNoPainel("assembl", { quem: adm });
    expect(grupos.find((g) => g.grupo === "Categorias")?.itens).toEqual([
      expect.objectContaining({ rotulo: "Assembleias", href: "/painel/configuracoes?aba=categorias" }),
    ]);
    expect(await buscarNoPainel("a", { quem: adm })).toEqual([]);
  });

  it("cada grupo só para quem pode vê-lo: a COM não vê categorias; o ATD não vê conteúdos, arquivos nem categorias", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const marca = randomUUID().slice(0, 6);
    await conteudoGravado(criados, adm, { tipo: "noticia", titulo: `Assembleias ${marca}` });
    await imagemGravada(criados, adm, `Assembleias ${marca}`);

    const daCom = await buscarNoPainel("Assembleias", { quem: await pessoaDaEquipe("COM") });
    expect(daCom.map((g) => g.grupo)).not.toContain("Categorias");
    expect(daCom.map((g) => g.grupo)).toContain("Conteúdos");
    expect(await buscarNoPainel("Assembleias", { quem: await pessoaDaEquipe("ATD") })).toEqual([]);
    expect(await buscarNoPainel("Assembleias", { quem: await pessoaDaEquipe("ADM_ATD") })).toEqual([]);
  });
});
