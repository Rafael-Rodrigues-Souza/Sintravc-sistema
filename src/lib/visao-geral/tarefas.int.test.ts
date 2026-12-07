import { afterAll, describe, expect, it } from "vitest";

import { bahiaParaUtc } from "@/lib/datas";
import { SemPermissao } from "@/lib/permissoes";
import { naBahia } from "@/testes/datas";
import { erroDe } from "@/testes/erro-de";
import { pessoaDaEquipe } from "@/testes/equipe";
import { conteudoGravado, criadosDaVisaoGeral, documentoNoAr, imagemGravada, parceiroNoSite } from "@/testes/visao-geral";

import { levantarSituacoes, tarefasDeAtencao, tarefasPara, type Situacoes } from "./tarefas";

// Longe das datas dos outros testes, que dividem o mesmo banco: as asserções olham só os próprios itens.
const AGORA = naBahia("2032-06-15", "09:00");
const DIA = 24 * 60 * 60 * 1000;

const criados = criadosDaVisaoGeral();
afterAll(() => criados.apagar());

const chaves = async (perfil: Parameters<typeof pessoaDaEquipe>[0]) =>
  (await tarefasDeAtencao({ quem: await pessoaDaEquipe(perfil), agora: AGORA })).map((t) => t.chave);

describe("Precisa de atenção (RN44, E74)", () => {
  it("CA-US20.1: edital com a vigência terminando em 2 dias vira a tarefa “encerra a vigência em 2 dias” com Revisar", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const edital = await documentoNoAr(criados, adm, "edital", { fim: "2032-06-17" });

    const tarefas = await tarefasDeAtencao({ quem: adm, agora: AGORA });

    expect(tarefas.find((t) => t.chave === `vigencia:${edital.id}`)).toEqual({
      chave: `vigencia:${edital.id}`,
      tipo: "vigencia",
      titulo: `${edital.titulo} encerra a vigência em 2 dias`,
      texto: "Vigência até 17/06. Atualize o documento ou arquive-o.",
      acao: "Revisar",
      link: `/painel/conteudos/documento/${edital.id}`,
    });
  });

  it("vigência: de hoje até 2 dias; fora disso, edital sem vigência ligada e documento que não está no ar ficam de fora", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const hoje = await documentoNoAr(criados, adm, "acordo", { fim: "2032-06-15" });
    const tres = await documentoNoAr(criados, adm, "acordo", { fim: "2032-06-18" });
    const ontem = await documentoNoAr(criados, adm, "acordo", { fim: "2032-06-14" });
    const desligada = await documentoNoAr(criados, adm, "edital", { fim: "2032-06-16", temVigencia: false });

    const tarefas = await tarefasDeAtencao({ quem: adm, agora: AGORA });
    const ids = tarefas.map((t) => t.chave);

    expect(tarefas.find((t) => t.chave === `vigencia:${hoje.id}`)?.titulo).toContain("encerra a vigência hoje");
    expect(ids).not.toContain(`vigencia:${tres.id}`);
    expect(ids).not.toContain(`vigencia:${ontem.id}`);
    expect(ids).not.toContain(`vigencia:${desligada.id}`);
  });

  it("publicação agendada para hoje, no dia da Bahia, leva ao editor com Conferir", async () => {
    const com = await pessoaDaEquipe("COM");
    const hoje = await conteudoGravado(criados, com, { tipo: "noticia", estado: "agendado", agendadoPara: naBahia("2032-06-15", "23:30") });
    const amanha = await conteudoGravado(criados, com, { tipo: "noticia", estado: "agendado", agendadoPara: naBahia("2032-06-16", "00:10") });

    const tarefas = await tarefasDeAtencao({ quem: com, agora: AGORA });

    expect(tarefas.find((t) => t.chave === `agendado:${hoje.id}`)).toMatchObject({
      titulo: "Publicação agendada para hoje às 23h30",
      texto: `“${hoje.titulo}”`,
      acao: "Conferir",
      link: `/painel/conteudos/noticia/${hoje.id}`,
    });
    expect(tarefas.map((t) => t.chave)).not.toContain(`agendado:${amanha.id}`);
  });

  it("rascunho parado é o sem mudança há mais de 7 dias (8 entra, 7 exatos não); todos viram uma tarefa com Abrir", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const parado = await conteudoGravado(criados, adm, { tipo: "noticia", atualizadoEm: new Date(AGORA.getTime() - 8 * DIA) });
    const seteExatos = await conteudoGravado(criados, adm, { tipo: "noticia", atualizadoEm: new Date(AGORA.getTime() - 7 * DIA) });

    const { rascunhos } = await levantarSituacoes(AGORA, null);
    const tarefa = (await tarefasDeAtencao({ quem: adm, agora: AGORA })).find((t) => t.chave === "rascunhos");

    expect(rascunhos.map((r) => r.id)).toContain(parado.id);
    expect(rascunhos.map((r) => r.id)).not.toContain(seteExatos.id);
    expect(tarefa).toMatchObject({ tipo: "rascunhos_parados", acao: "Abrir", titulo: rascunhos.length === 1 ? "1 rascunho parado há mais de 7 dias" : `${rascunhos.length} rascunhos parados há mais de 7 dias` });
  });

  it("imagens sem texto alternativo (nulo ou em branco) somam numa tarefa que leva à Mídia filtrada", async () => {
    const com = await pessoaDaEquipe("COM");
    const antes = (await tarefasDeAtencao({ quem: com, agora: AGORA })).find((t) => t.chave === "imagens");
    const total = (t?: { titulo: string }) => Number(t?.titulo.split(" ")[0] ?? 0);
    await imagemGravada(criados, com, null);
    await imagemGravada(criados, com, "   ");
    await imagemGravada(criados, com, "Diretoria na assembleia");

    const depois = (await tarefasDeAtencao({ quem: com, agora: AGORA })).find((t) => t.chave === "imagens");

    expect(total(depois) - total(antes)).toBe(2);
    expect(depois).toMatchObject({ acao: "Corrigir", link: "/painel/midia?filtro=sem_alt" });
  });

  it("parceiro no site que vence em até 30 dias leva ao parceiro em Benefícios", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const perto = await parceiroNoSite(criados, adm, bahiaParaUtc("2032-06-26", "00:00")!); // válido até 25/06
    const longe = await parceiroNoSite(criados, adm, bahiaParaUtc("2032-08-01", "00:00")!);

    const tarefas = await tarefasDeAtencao({ quem: adm, agora: AGORA });

    expect(tarefas.find((t) => t.chave === `parceiro:${perto.id}`)).toMatchObject({
      titulo: `Parceria “${perto.nome}” vence em 10 dias`,
      texto: "Válida até 25/06/2032. Renove o período ou deixe sair do site.",
      acao: "Revisar",
      link: `/painel/beneficios?parceiro=${perto.id}`,
    });
    expect(tarefas.map((t) => t.chave)).not.toContain(`parceiro:${longe.id}`);
  });

  it("cada perfil vê só o que pode corrigir: o COM não vê vigência nem parceiro; ATD e ADM Atendimento não abrem a lista", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const edital = await documentoNoAr(criados, adm, "edital", { fim: "2032-06-16" });
    const p = await parceiroNoSite(criados, adm, bahiaParaUtc("2032-06-20", "00:00")!);

    expect(await chaves("ADM_COM")).toEqual(expect.arrayContaining([`vigencia:${edital.id}`, `parceiro:${p.id}`]));
    const daCom = await chaves("COM");
    expect(daCom).not.toContain(`vigencia:${edital.id}`);
    expect(daCom).not.toContain(`parceiro:${p.id}`);
    expect(await erroDe(tarefasDeAtencao({ quem: await pessoaDaEquipe("ATD"), agora: AGORA }))).toBeInstanceOf(SemPermissao);
    expect(await erroDe(tarefasDeAtencao({ quem: await pessoaDaEquipe("ADM_ATD"), agora: AGORA }))).toBeInstanceOf(SemPermissao);
  });

  it("um rascunho só leva direto ao editor; vários, à lista de rascunhos", () => {
    const com = { tipo: "equipe", id: "com", perfil: "COM" } as const;
    const rascunho = { id: "r1", tipo: "noticia", titulo: "Campanha de saúde", autorId: "com", atualizadoEm: AGORA } as const;
    const base: Situacoes = { documentos: [], agendadosHoje: [], rascunhos: [rascunho], imagensSemAlt: 0, parceiros: [], diasParado: 7 };

    expect(tarefasPara(com, base)).toEqual([
      expect.objectContaining({ titulo: "1 rascunho parado há mais de 7 dias", texto: "“Campanha de saúde”", link: "/painel/conteudos/noticia/r1" }),
    ]);
    const varios = tarefasPara(com, { ...base, rascunhos: [rascunho, { ...rascunho, id: "r2", titulo: "B" }, { ...rascunho, id: "r3", titulo: "C" }] });
    expect(varios[0]).toMatchObject({ texto: "“Campanha de saúde”, “B” e mais 1", link: "/painel/conteudos?estado=rascunho" });
  });
});
