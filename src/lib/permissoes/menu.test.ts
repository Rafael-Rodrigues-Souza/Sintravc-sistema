import { describe, expect, it } from "vitest";

import { areaDoCaminho, itensDoMenu, menuDoCelular, telaComBarraPropria, type GrupoDoMenu } from "./menu";
import type { Quem } from ".";

const adm: Quem = { tipo: "equipe", id: "adm-1", perfil: "ADM" };
const com: Quem = { tipo: "equipe", id: "com-1", perfil: "COM" };
const admCom: Quem = { tipo: "equipe", id: "admcom-1", perfil: "ADM_COM" };
const admAtd: Quem = { tipo: "equipe", id: "admatd-1", perfil: "ADM_ATD" };
const atd: Quem = { tipo: "equipe", id: "atd-1", perfil: "ATD" };

/** Só os títulos e rótulos, para comparar com o Figma. */
function resumo(quem: Quem) {
  return itensDoMenu(quem).map((grupo) => [grupo.titulo, grupo.itens.map((i) => i.rotulo)]);
}

describe("itensDoMenu (RN06, RF31)", () => {
  it("Comunicação: o menu da tela 403 do Figma (293:42423)", () => {
    expect(resumo(com)).toEqual([
      [null, ["Visão geral"]],
      ["Publicações", ["Conteúdos", "Comunicados", "Rádio Chofer"]],
      ["Site", ["Página inicial", "Mídia"]],
    ]);
  });

  it("Administrador geral: o menu da Navegação do Figma (107:715); no Atendimento, Agendamentos (E67) e Serviços (E66) na Fase 1", () => {
    expect(resumo(adm)).toEqual([
      [null, ["Visão geral"]],
      ["Publicações", ["Conteúdos", "Comunicados", "Rádio Chofer"]],
      ["Site", ["Página inicial", "Benefícios", "Mídia"]],
      ["Administração", ["Atividade", "Equipe e perfis", "Configurações"]],
      ["Atendimento", ["Agendamentos", "Serviços"]],
    ]);
  });

  it("ADM Comunicação: o menu da Comunicação, mais Benefícios, Atividade e Configurações, sem Equipe (E65)", () => {
    expect(resumo(admCom)).toEqual([
      [null, ["Visão geral"]],
      ["Publicações", ["Conteúdos", "Comunicados", "Rádio Chofer"]],
      ["Site", ["Página inicial", "Benefícios", "Mídia"]],
      ["Administração", ["Atividade", "Configurações"]],
    ]);
  });

  it("ADM Atendimento e Atendimento: Agendamentos (E67) e Serviços (E66) na Fase 1; a Agenda é a primeira área: quem não tem Visão geral entra nela", () => {
    for (const quem of [admAtd, atd]) {
      expect(resumo(quem)).toEqual([["Atendimento", ["Agendamentos", "Serviços"]]]);
      expect(itensDoMenu(quem)[0]!.itens[0]!.href).toBe("/painel/agenda");
    }
  });

  it("Relatórios não tem item no menu: são a aba da Agenda (E69), também na Fase 2", () => {
    expect(itensDoMenu(admAtd, { fase: 2 }).map((g) => [g.titulo, g.itens.map((i) => i.rotulo)])).toEqual([
      ["Atendimento", ["Agendamentos", "Serviços"]],
    ]);
  });

  it("cada item leva ao endereço da área", () => {
    const enderecos = itensDoMenu(adm).flatMap((g) => g.itens.map((i) => i.href));
    expect(enderecos).toEqual([
      "/painel",
      "/painel/conteudos",
      "/painel/comunicados",
      "/painel/radio",
      "/painel/pagina-inicial",
      "/painel/beneficios",
      "/painel/midia",
      "/painel/atividade",
      "/painel/equipe",
      "/painel/configuracoes",
      "/painel/agenda",
      "/painel/servicos",
    ]);
  });

  it("quem não é da equipe não tem menu", () => {
    expect(itensDoMenu({ tipo: "visitante" })).toEqual([]);
  });
});

describe("areaDoCaminho", () => {
  it.each([
    ["/painel", "Visão geral"],
    ["/painel/equipe", "Equipe e perfis"],
    ["/painel/conteudos/noticias/42/editar", "Conteúdos"],
    ["/painel/pagina-inicial", "Página inicial"],
  ])("%s → %s", (caminho, rotulo) => {
    expect(areaDoCaminho(caminho)?.rotulo).toBe(rotulo);
  });

  it("fora do painel, nenhuma área", () => {
    expect(areaDoCaminho("/noticias")).toBeUndefined();
  });
});

describe("menuDoCelular (E49; Figma M 119:3528)", () => {
  const rotulos = (grupos: GrupoDoMenu[]) => grupos.map((g) => [g.titulo, g.itens.map((i) => i.rotulo)]);

  it("Comunicação: Início, Conteúdos e Comunicados na barra; o resto no “Mais”, com os grupos", () => {
    const { barra, mais } = menuDoCelular(itensDoMenu(com));
    expect(barra.map((i) => [i.rotulo, i.href])).toEqual([
      ["Início", "/painel"],
      ["Conteúdos", "/painel/conteudos"],
      ["Comunicados", "/painel/comunicados"],
    ]);
    expect(rotulos(mais)).toEqual([
      ["Publicações", ["Rádio Chofer"]],
      ["Site", ["Página inicial", "Mídia"]],
    ]);
  });

  it("Administrador geral: a Administração também vai para o “Mais”", () => {
    expect(rotulos(menuDoCelular(itensDoMenu(adm)).mais)).toEqual([
      ["Publicações", ["Rádio Chofer"]],
      ["Site", ["Página inicial", "Benefícios", "Mídia"]],
      ["Administração", ["Atividade", "Equipe e perfis", "Configurações"]],
      ["Atendimento", ["Agendamentos", "Serviços"]],
    ]);
  });

  it("Atendimento: barra de baixo vazia e Agendamentos e Serviços no “Mais” (E66, E67)", () => {
    const menu = menuDoCelular(itensDoMenu(atd));
    expect(menu.barra).toEqual([]);
    expect(rotulos(menu.mais)).toEqual([["Atendimento", ["Agendamentos", "Serviços"]]]);
  });

  it("ADM Comunicação: Benefícios no grupo Site e a Administração sem Equipe no “Mais” (E65)", () => {
    expect(rotulos(menuDoCelular(itensDoMenu(admCom)).mais)).toEqual([
      ["Publicações", ["Rádio Chofer"]],
      ["Site", ["Página inicial", "Benefícios", "Mídia"]],
      ["Administração", ["Atividade", "Configurações"]],
    ]);
  });

  it("a barra só tem o que veio de itensDoMenu: sem Comunicados no menu, sem Comunicados na barra", () => {
    const semComunicados = itensDoMenu(com).map((g) => ({ ...g, itens: g.itens.filter((i) => i.area !== "comunicados") }));
    expect(menuDoCelular(semComunicados).barra.map((i) => i.rotulo)).toEqual(["Início", "Conteúdos"]);
  });

  it("sem menu, nada na barra nem no “Mais”", () => {
    expect(menuDoCelular([])).toEqual({ barra: [], mais: [] });
  });
});

describe("telaComBarraPropria (E49)", () => {
  it.each([
    ["/painel/conteudos/noticia/nova", true],
    ["/painel/conteudos/noticia/0193b1c2-aaaa-7bbb-8ccc-1234567890ab", true],
    ["/painel/conteudos/documento/nova", true],
    ["/painel/conteudos/documento/0193b1c2-aaaa-7bbb-8ccc-1234567890ab", true],
    ["/painel", false],
    ["/painel/conteudos", false],
    ["/painel/midia", false],
  ])("%s → %s", (caminho, esperado) => {
    expect(telaComBarraPropria(caminho)).toBe(esperado);
  });
});
