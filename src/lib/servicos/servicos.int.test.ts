import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { pessoaEquipe, servico, servicoHorario, servicoResponsavel } from "@/lib/db/schema";
import { pode, SemPermissao, type Perfil, type QuemDaEquipe } from "@/lib/permissoes";
import { pessoaDaEquipe } from "@/testes/equipe";
import { atividadesDe } from "@/testes/noticias";

import { ErroServico, type CamposServico } from "./regras";
import { listarServicos, responsaveisPossiveis, salvarServico } from "./servicos";
import { servicosDoSite, servicosNoSite, servicosParaAChamada } from "./site";

const criados = { servicos: [] as string[] };

afterAll(async () => {
  // As faixas e os responsáveis saem em cascata. A Atividade é só inserção e fica.
  if (criados.servicos.length) await banco().delete(servico).where(inArray(servico.id, criados.servicos));
});

const campos = (mais: Partial<CamposServico> = {}): CamposServico => ({
  nome: `Jurídico ${crypto.randomUUID().slice(0, 6)}`,
  descricao: "Orientação sobre direitos trabalhistas.",
  icone: "Scale",
  duracaoMin: 30,
  capacidade: 1,
  limiteMensal: null,
  local: "Sede, sala 2",
  abertoNoSite: true,
  indisponivel: false,
  responsaveisIds: [],
  horarios: [
    { diaSemana: 1, inicio: "08:00", fim: "12:00" },
    { diaSemana: 1, inicio: "14:00", fim: "17:00" },
  ],
  ...mais,
});

async function criar(quem: QuemDaEquipe, mais: Partial<CamposServico> = {}) {
  const c = campos(mais);
  const { id } = await salvarServico({ campos: c }, { quem });
  criados.servicos.push(id);
  return { id, campos: c };
}

async function gravado(id: string) {
  const [linha] = await banco().select().from(servico).where(eq(servico.id, id));
  const faixas = await banco().select().from(servicoHorario).where(eq(servicoHorario.servicoId, id)).orderBy(servicoHorario.diaSemana, servicoHorario.inicio);
  const resp = await banco().select().from(servicoResponsavel).where(eq(servicoResponsavel.servicoId, id));
  return { linha: linha!, faixas: faixas.map((f) => `${f.diaSemana} ${f.inicio}-${f.fim}`), responsaveis: resp.map((r) => r.pessoaId).sort() };
}

describe("criar serviço (RF62, RN19)", () => {
  it("o ADM cria com faixas e responsável; a Atividade fica na mesma transação; aparece no site", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const ana = await pessoaDaEquipe("ATD", "Ana Lima");
    const { id, campos: c } = await criar(adm, { responsaveisIds: [ana.id] });

    const g = await gravado(id);
    expect(g.linha).toMatchObject({ nome: c.nome, icone: "Scale", duracaoMin: 30, abertoNoSite: true, criadoPor: adm.id });
    expect(g.faixas).toEqual(["1 08:00:00-12:00:00", "1 14:00:00-17:00:00"]);
    expect(g.responsaveis).toEqual([ana.id]);

    const atividades = await atividadesDe(id);
    expect(atividades).toHaveLength(1);
    expect(atividades[0]).toMatchObject({ acao: "servico.criar", atorTipo: "pessoa", atorId: adm.id });

    const site = await servicosDoSite();
    expect(site.find((s) => s.id === id)).toMatchObject({
      nome: c.nome,
      local: "Sede, sala 2",
      horarios: ["Seg · 8h às 12h e 14h às 17h"],
      indisponivel: false,
    });
  });

  it.each<Perfil>(["ATD", "ADM_ATD", "ADM_COM", "COM"])("%s não cria serviço", async (perfil) => {
    const quem = await pessoaDaEquipe(perfil);
    await expect(salvarServico({ campos: campos() }, { quem })).rejects.toBeInstanceOf(SemPermissao);
  });

  it("responsável que não é Atendimento é recusado, sem gravar nada", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const com = await pessoaDaEquipe("COM");
    const nome = `Recusado ${crypto.randomUUID().slice(0, 6)}`;
    await expect(salvarServico({ campos: campos({ nome, responsaveisIds: [com.id] }) }, { quem: adm })).rejects.toBeInstanceOf(ErroServico);
    expect(await banco().select().from(servico).where(eq(servico.nome, nome))).toHaveLength(0);
  });

  it("responsável desativado é recusado", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const saiu = await pessoaDaEquipe("ATD");
    await banco().update(pessoaEquipe).set({ situacao: "desativada" }).where(eq(pessoaEquipe.id, saiu.id));
    await expect(salvarServico({ campos: campos({ responsaveisIds: [saiu.id] }) }, { quem: adm })).rejects.toBeInstanceOf(ErroServico);
  });

  it("faixas sobrepostas são recusadas pelo servidor", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const horarios = [
      { diaSemana: 2, inicio: "08:00", fim: "12:00" },
      { diaSemana: 2, inicio: "11:00", fim: "13:00" },
    ];
    await expect(salvarServico({ campos: campos({ horarios }) }, { quem: adm })).rejects.toMatchObject({ campo: "horario-2" });
  });
});

describe("alterar serviço (RF61, RN19, RN37)", () => {
  it("o ATD responsável altera horários, duração e local do seu serviço", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const ana = await pessoaDaEquipe("ATD");
    const { id, campos: c } = await criar(adm, { responsaveisIds: [ana.id] });

    const horarios = [{ diaSemana: 3, inicio: "09:00", fim: "11:30" }];
    await salvarServico({ id, campos: { ...c, horarios, duracaoMin: 45, local: "Sede, sala 3" } }, { quem: ana });

    const g = await gravado(id);
    expect(g.faixas).toEqual(["3 09:00:00-11:30:00"]);
    expect(g.linha).toMatchObject({ duracaoMin: 45, local: "Sede, sala 3", atualizadoPor: ana.id });
    const atividades = await atividadesDe(id);
    expect(atividades.at(-1)).toMatchObject({
      acao: "servico.editar",
      atorId: ana.id,
      detalhe: {
        horarios: { de: ["1 08:00-12:00", "1 14:00-17:00"], para: ["3 09:00-11:30"] },
        duracao_min: { de: 30, para: 45 },
        local: { de: "Sede, sala 2", para: "Sede, sala 3" },
      },
    });
  });

  it("o ATD não altera o serviço de outro: o servidor nega, sem mudança e sem Atividade", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const ana = await pessoaDaEquipe("ATD");
    const paulo = await pessoaDaEquipe("ATD");
    const { id, campos: c } = await criar(adm, { responsaveisIds: [paulo.id] });
    const antes = await gravado(id);

    const horarios = [{ diaSemana: 5, inicio: "08:00", fim: "09:00" }];
    await expect(salvarServico({ id, campos: { ...c, horarios } }, { quem: ana })).rejects.toBeInstanceOf(SemPermissao);

    expect(await gravado(id)).toEqual(antes);
    expect(await atividadesDe(id)).toHaveLength(1);
  });

  it.each<[string, Partial<CamposServico>]>([
    ["o nome", { nome: "Outro nome" }],
    ["o ícone", { icone: "Bus" }],
    ["a capacidade", { capacidade: 3 }],
    ["o limite", { limiteMensal: 2 }],
    ["o indisponível", { indisponivel: true }],
    ["o “Aparece no site”", { abertoNoSite: false }],
  ])("o ATD responsável não muda %s: recusa o pedido inteiro", async (_rotulo, mais) => {
    const adm = await pessoaDaEquipe("ADM");
    const ana = await pessoaDaEquipe("ATD");
    const { id, campos: c } = await criar(adm, { responsaveisIds: [ana.id] });
    const antes = await gravado(id);

    // Junto com uma mudança permitida (o local): nada é gravado.
    await expect(salvarServico({ id, campos: { ...c, ...mais, local: "Outro local" } }, { quem: ana })).rejects.toBeInstanceOf(SemPermissao);
    expect(await gravado(id)).toEqual(antes);
    expect(await atividadesDe(id)).toHaveLength(1);
  });

  it("o ATD responsável não muda os responsáveis", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const ana = await pessoaDaEquipe("ATD");
    const paulo = await pessoaDaEquipe("ATD");
    const { id, campos: c } = await criar(adm, { responsaveisIds: [ana.id] });
    await expect(salvarServico({ id, campos: { ...c, responsaveisIds: [ana.id, paulo.id] } }, { quem: ana })).rejects.toBeInstanceOf(SemPermissao);
  });

  it("o ADM Atendimento vê os serviços, mas é negado em qualquer campo, sem mudança e sem Atividade", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const tania = await pessoaDaEquipe("ADM_ATD");
    const { id, campos: c } = await criar(adm);
    const antes = await gravado(id);

    expect((await listarServicos({ quem: tania })).find((s) => s.id === id)?.pode).toEqual({ funcionamento: false, cadastro: false, site: false });
    for (const mais of [{}, { local: "Outro" }, { horarios: [] }, { nome: "Outro" }, { abertoNoSite: false }] as Partial<CamposServico>[]) {
      await expect(salvarServico({ id, campos: { ...c, ...mais } }, { quem: tania })).rejects.toBeInstanceOf(SemPermissao);
    }
    expect(await gravado(id)).toEqual(antes);
    expect(await atividadesDe(id)).toHaveLength(1);
  });

  it("o ADM altera tudo; salvar sem mudança não registra Atividade", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const ana = await pessoaDaEquipe("ATD");
    const { id, campos: c } = await criar(adm);

    await salvarServico({ id, campos: c }, { quem: adm });
    expect(await atividadesDe(id)).toHaveLength(1);

    await salvarServico({ id, campos: { ...c, nome: `${c.nome} 2`, abertoNoSite: false, responsaveisIds: [ana.id], indisponivel: true } }, { quem: adm });
    const g = await gravado(id);
    expect(g.linha).toMatchObject({ nome: `${c.nome} 2`, abertoNoSite: false, indisponivel: true });
    expect(g.responsaveis).toEqual([ana.id]);
    expect((await atividadesDe(id)).at(-1)?.detalhe).toMatchObject({ aparece_no_site: { de: true, para: false }, responsaveis_ids: { de: [], para: [ana.id] } });
  });

  it("serviço que não existe", async () => {
    const adm = await pessoaDaEquipe("ADM");
    await expect(salvarServico({ id: crypto.randomUUID(), campos: campos() }, { quem: adm })).rejects.toBeInstanceOf(ErroServico);
  });
});

describe("ver serviços (matriz servico.ver)", () => {
  it.each<Perfil>(["ADM_COM", "COM"])("%s não vê Serviços", async (perfil) => {
    const quem = await pessoaDaEquipe(perfil);
    expect(pode(quem, "ver", { tipo: "servico", responsaveisIds: [] })).toBe(false);
    await expect(listarServicos({ quem })).rejects.toBeInstanceOf(SemPermissao);
    await expect(responsaveisPossiveis({ quem })).rejects.toBeInstanceOf(SemPermissao);
  });

  it("o ATD vê todos; altera o funcionamento só dos seus", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const ana = await pessoaDaEquipe("ATD");
    const meu = await criar(adm, { responsaveisIds: [ana.id] });
    const deOutro = await criar(adm);
    const lista = await listarServicos({ quem: ana });
    expect(lista.find((s) => s.id === meu.id)?.pode).toEqual({ funcionamento: true, cadastro: false, site: false });
    expect(lista.find((s) => s.id === deOutro.id)?.pode).toEqual({ funcionamento: false, cadastro: false, site: false });
  });

  it("a lista de responsáveis tem só o Atendimento não desativado", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const ana = await pessoaDaEquipe("ATD");
    const com = await pessoaDaEquipe("COM");
    const ids = (await responsaveisPossiveis({ quem: adm })).map((p) => p.id);
    expect(ids).toContain(ana.id);
    expect(ids).not.toContain(com.id);
  });
});

describe("site e Chamada (E66)", () => {
  it("desligar “Aparece no site” tira o serviço da página; o indisponível continua, com o selo", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const fora = await criar(adm, { abertoNoSite: false });
    const exames = await criar(adm, { indisponivel: true });
    const site = await servicosDoSite();
    expect(site.some((s) => s.id === fora.id)).toBe(false);
    expect(site.find((s) => s.id === exames.id)).toMatchObject({ indisponivel: true });

    expect(await servicosNoSite([fora.id, exames.id])).toEqual(new Set([exames.id]));

    const naJanela = await servicosParaAChamada([fora.id]);
    expect(naJanela.find((s) => s.id === fora.id)).toMatchObject({ noSite: false });
    expect(naJanela.find((s) => s.id === exames.id)).toMatchObject({ noSite: true });
    expect((await servicosParaAChamada([])).some((s) => s.id === fora.id)).toBe(false);
  });
});
