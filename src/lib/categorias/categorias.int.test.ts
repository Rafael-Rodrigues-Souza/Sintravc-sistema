import { randomUUID } from "node:crypto";

import { asc, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { carregarNoticia } from "@/lib/conteudos/carregar";
import { restaurarVersao } from "@/lib/conteudos/ciclo-de-vida";
import { agendarNoticia } from "@/lib/conteudos/agendar";
import { publicarNoticia } from "@/lib/conteudos/publicar";
import { salvarRascunhoNoticia } from "@/lib/conteudos/salvar";
import { banco } from "@/lib/db";
import { publicarDocumento } from "@/lib/documentos/publicar";
import { salvarRascunhoDocumento } from "@/lib/documentos/salvar";
import { restaurarVersaoDocumento } from "@/lib/documentos/versoes";
import { categoria, conteudo, episodio, parceiro } from "@/lib/db/schema";
import { SemPermissao, type Perfil, type QuemDaEquipe } from "@/lib/permissoes";
import { filaEmMemoria } from "@/lib/tarefas/fila";
import { erroDe } from "@/testes/erro-de";
import { documentoCompleto, documentoSalvo, edicaoDoDocumento } from "@/testes/documentos";
import { edicaoDe, pessoaDaEquipe } from "@/testes/equipe";
import { atividadesDe, noticiaCompleta, rascunhoSalvo } from "@/testes/noticias";

import { criarCategoria, editarCategoria, excluirCategoria, listarCategoriasComUsos, moverCategoria } from ".";
import { ErroCategoria } from "./regras";

/** O que este arquivo cria: apagado no fim, para não aparecer nos testes de outros arquivos. */
const criadas: string[] = [];
const conteudos: string[] = [];
const episodios: string[] = [];
const parceiros: string[] = [];

afterAll(async () => {
  if (conteudos.length) await banco().delete(conteudo).where(inArray(conteudo.id, conteudos));
  if (episodios.length) await banco().delete(episodio).where(inArray(episodio.id, episodios));
  if (parceiros.length) await banco().delete(parceiro).where(inArray(parceiro.id, parceiros));
  if (criadas.length) await banco().delete(categoria).where(inArray(categoria.id, criadas));
});

const nomeNovo = (prefixo = "Categoria") => `${prefixo} ${randomUUID().slice(0, 8)}`;

async function nova(quem: QuemDaEquipe, mais: Partial<{ nome: string; cor: string; escopos: string[] }> = {}) {
  const { id } = await criarCategoria({ nome: nomeNovo(), cor: "azul", escopos: ["noticias"], ...mais }, { quem });
  criadas.push(id);
  return id;
}

async function linha(id: string) {
  const [l] = await banco().select().from(categoria).where(eq(categoria.id, id));
  return l;
}

const fila = () => filaEmMemoria().fila;

async function noticiaRascunho(quem: QuemDaEquipe, categoriaId: string) {
  const r = await rascunhoSalvo(quem, await noticiaCompleta({ categoriaId }));
  conteudos.push(r.id);
  return r;
}

async function noticiaPublicada(quem: QuemDaEquipe, categoriaId: string) {
  const r = await noticiaRascunho(quem, categoriaId);
  await publicarNoticia({ id: r.id, revisaoBase: r.revisao }, { quem, fila: fila() });
  return r.id;
}

async function noticiaAgendada(quem: QuemDaEquipe, categoriaId: string) {
  const r = await noticiaRascunho(quem, categoriaId);
  const resultado = await agendarNoticia({ id: r.id, revisaoBase: r.revisao, para: new Date(Date.now() + 7 * 86_400_000) }, { quem, fila: fila() });
  expect(resultado).toMatchObject({ tipo: "agendada" });
  return r.id;
}

/** Muda a categoria da cópia de trabalho sem publicar: a versão no ar continua com a anterior. */
async function trocarCategoriaSemPublicar(quem: QuemDaEquipe, id: string, categoriaId: string) {
  const atual = (await carregarNoticia(id, { quem }))!;
  const r = await salvarRascunhoNoticia({ id, revisaoBase: atual.revisao, dados: { ...atual.dados, categoriaId } }, edicaoDe(quem));
  expect(r.tipo).toBe("salvo");
}

describe("Categorias: permissões (spec §4, RN08)", () => {
  it("ADM e ADM Comunicação criam", async () => {
    for (const perfil of ["ADM", "ADM_COM"] as Perfil[]) {
      const id = await nova(await pessoaDaEquipe(perfil));
      expect(await linha(id)).toBeDefined();
    }
  });

  it.each<Perfil>(["COM", "ATD", "ADM_ATD"])("%s não cria, não edita, não move, não exclui e não lista", async (perfil) => {
    const quem = await pessoaDaEquipe(perfil);
    const id = await nova(await pessoaDaEquipe("ADM"));
    const campos = { nome: nomeNovo(), cor: "azul", escopos: ["noticias"] };
    await expect(criarCategoria(campos, { quem })).rejects.toBeInstanceOf(SemPermissao);
    await expect(editarCategoria({ id, ...campos }, { quem })).rejects.toBeInstanceOf(SemPermissao);
    await expect(moverCategoria({ id, direcao: "descer" }, { quem })).rejects.toBeInstanceOf(SemPermissao);
    await expect(excluirCategoria({ id }, { quem })).rejects.toBeInstanceOf(SemPermissao);
    await expect(listarCategoriasComUsos({ quem })).rejects.toBeInstanceOf(SemPermissao);
  });
});

describe("Categorias: criar e editar (RF54, E15, E72)", () => {
  it("cria no fim da lista, com a Atividade na mesma ação", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const nome = nomeNovo("Saúde");
    const id = await nova(quem, { nome, cor: "vermelho", escopos: ["radio", "beneficios"] });

    const criada = await linha(id);
    expect(criada).toMatchObject({ nome, cor: "vermelho", escopos: ["radio", "beneficios"] });
    const [ultima] = await banco().select({ id: categoria.id }).from(categoria).orderBy(asc(categoria.ordem)).limit(1).offset((await banco().$count(categoria)) - 1);
    expect(ultima!.id).toBe(id);
    expect(await atividadesDe(id)).toMatchObject([{ acao: "categoria.criar", atorTipo: "pessoa", atorId: quem.id }]);
  });

  it("recusa nome vazio, repetido (sem diferença de maiúsculas e acentos), cor fora da lista e nenhum lugar marcado", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const base = `Saúde ${randomUUID().slice(0, 6)}`;
    await nova(quem, { nome: base });

    const casos: [Record<string, unknown>, string][] = [
      [{ nome: "   " }, "nome"],
      [{ nome: base.toUpperCase().replace("Ú", "U") }, "nome"],
      [{ cor: "verde-limao" }, "cor"],
      [{ escopos: [] }, "escopos"],
      [{ escopos: ["noticias", "loja"] }, "escopos"],
    ];
    for (const [mudanca, campo] of casos) {
      const erro = await erroDe(criarCategoria({ nome: nomeNovo(), cor: "azul", escopos: ["noticias"], ...mudanca } as never, { quem }));
      expect(erro, JSON.stringify(mudanca)).toBeInstanceOf(ErroCategoria);
      expect(erro).toMatchObject({ campo });
    }
  });

  it("edita nome, cor e lugares; a Atividade guarda o antes e o depois", async () => {
    const quem = await pessoaDaEquipe("ADM_COM");
    const id = await nova(quem);
    const antes = (await linha(id))!;
    const nome = nomeNovo("Temas");

    await editarCategoria({ id, nome, cor: "marinho", escopos: ["noticias", "radio"] }, { quem });

    expect(await linha(id)).toMatchObject({ nome, cor: "marinho", escopos: ["noticias", "radio"] });
    expect((await atividadesDe(id)).at(-1)).toMatchObject({
      acao: "categoria.editar",
      atorId: quem.id,
      detalhe: { de: { nome: antes.nome, cor: "azul", escopos: ["noticias"] }, para: { nome, cor: "marinho", escopos: ["noticias", "radio"] } },
    });
  });

  it("sem mudança, não grava nem registra Atividade", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const id = await nova(quem);
    const l = (await linha(id))!;
    await editarCategoria({ id, nome: l.nome, cor: l.cor, escopos: l.escopos }, { quem });
    expect(await atividadesDe(id)).toHaveLength(1);
  });

  it("não tira um lugar em uso: desmarcar Rádio Chofer de um tema com episódio", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const id = await nova(quem, { escopos: ["noticias", "radio"] });
    const [ep] = await banco()
      .insert(episodio)
      .values({ numero: 900_000 + Math.floor(Math.random() * 99_999), youtubeId: randomUUID().slice(0, 11), titulo: "Episódio", temaCategoriaId: id, criadoPor: quem.id, atualizadoPor: quem.id })
      .returning({ id: episodio.id });
    episodios.push(ep!.id);

    const erro = await erroDe(editarCategoria({ id, nome: (await linha(id))!.nome, cor: "azul", escopos: ["noticias"] }, { quem }));
    expect(erro).toBeInstanceOf(ErroCategoria);
    expect(erro).toMatchObject({ codigo: "em_uso", campo: "escopos" });
    expect((erro as Error).message).toContain("1 episódio do Rádio Chofer");
    expect((await linha(id))!.escopos).toEqual(["noticias", "radio"]);
  });
});

describe("Categorias: ordem com Subir e Descer (E72)", () => {
  it("troca de lugar com a vizinha e registra na Atividade; na ponta não faz nada", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const a = await nova(quem);
    const b = await nova(quem);
    const ordem = async () => (await listarCategoriasComUsos({ quem })).map((c) => c.id).filter((id) => id === a || id === b);

    expect(await ordem()).toEqual([a, b]);
    await moverCategoria({ id: b, direcao: "subir" }, { quem });
    expect(await ordem()).toEqual([b, a]);
    expect((await atividadesDe(b)).at(-1)).toMatchObject({ acao: "categoria.mover", detalhe: { direcao: "subir" } });

    const todas = await listarCategoriasComUsos({ quem });
    const primeira = todas[0]!.id;
    const antes = await atividadesDe(primeira);
    await moverCategoria({ id: primeira, direcao: "subir" }, { quem });
    expect((await listarCategoriasComUsos({ quem }))[0]!.id).toBe(primeira);
    expect(await atividadesDe(primeira)).toHaveLength(antes.length);
  });
});

describe("Categorias: não excluir em uso (CA da #20, E72)", () => {
  it("sem uso: exclui, com a Atividade", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const id = await nova(quem);
    await excluirCategoria({ id }, { quem });
    expect(await linha(id)).toBeUndefined();
    expect((await atividadesDe(id)).at(-1)).toMatchObject({ acao: "categoria.excluir", atorId: quem.id });
  });

  it("notícia em rascunho, agendada e publicada: recusa e diz onde está o uso", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const id = await nova(quem);
    await noticiaRascunho(quem, id);
    await noticiaAgendada(quem, id);
    await noticiaPublicada(quem, id);

    const erro = await erroDe(excluirCategoria({ id }, { quem }));
    expect(erro).toBeInstanceOf(ErroCategoria);
    expect(erro).toMatchObject({ codigo: "em_uso" });
    expect((erro as Error).message).toBe("Não dá para excluir: a categoria está em uso em 3 notícias (1 agendada, 1 rascunho).");
    expect(await linha(id)).toBeDefined();
    expect((await listarCategoriasComUsos({ quem })).find((c) => c.id === id)).toMatchObject({ usos: 3 });
  });

  it("notícia agendada sozinha também segura a categoria", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const id = await nova(quem);
    await noticiaAgendada(quem, id);
    const erro = await erroDe(excluirCategoria({ id }, { quem }));
    expect((erro as Error).message).toBe("Não dá para excluir: a categoria está em uso em 1 notícia (agendada).");
  });

  it("a versão no ar conta, mesmo quando a cópia de trabalho já mudou de categoria", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const noAr = await nova(quem);
    const outra = await nova(quem);
    const id = await noticiaPublicada(quem, noAr);
    await trocarCategoriaSemPublicar(quem, id, outra);

    const erro = await erroDe(excluirCategoria({ id: noAr }, { quem }));
    expect(erro).toMatchObject({ codigo: "em_uso" });
    expect((erro as Error).message).toContain("1 notícia");
  });

  it("uma versão antiga do histórico não segura a categoria", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const antiga = await nova(quem);
    const atual = await nova(quem);
    const id = await noticiaPublicada(quem, antiga);
    await trocarCategoriaSemPublicar(quem, id, atual);
    const aberta = (await carregarNoticia(id, { quem }))!;
    await publicarNoticia({ id, revisaoBase: aberta.revisao }, { quem, fila: fila() });

    await excluirCategoria({ id: antiga }, { quem });
    expect(await linha(antiga)).toBeUndefined();
  });

  it("episódio e parceiro também seguram, com o nome de cada um na mensagem", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const id = await nova(quem, { escopos: ["radio", "beneficios"] });
    for (const n of [1, 2]) {
      const [ep] = await banco()
        .insert(episodio)
        .values({ numero: 800_000 + n * 1000 + Math.floor(Math.random() * 999), youtubeId: randomUUID().slice(0, 11), titulo: "Ep", temaCategoriaId: id, criadoPor: quem.id, atualizadoPor: quem.id })
        .returning({ id: episodio.id });
      episodios.push(ep!.id);
    }
    const [p] = await banco()
      .insert(parceiro)
      .values({ nome: "Ótica Visão", categoriaId: id, criadoPor: quem.id, atualizadoPor: quem.id })
      .returning({ id: parceiro.id });
    parceiros.push(p!.id);

    const erro = await erroDe(excluirCategoria({ id }, { quem }));
    expect((erro as Error).message).toBe(
      "Não dá para excluir: a categoria está em uso em 2 episódios do Rádio Chofer (2 rascunhos) e 1 parceiro de Benefícios (rascunho).",
    );
  });
});

describe("Restaurar uma versão cuja categoria não está mais disponível (E72)", () => {
  it("notícia: a versão volta sem categoria, avisa e registra na Atividade", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const antiga = await nova(quem);
    const atual = await nova(quem);
    const id = await noticiaPublicada(quem, antiga);
    await trocarCategoriaSemPublicar(quem, id, atual);
    await publicarNoticia({ id, revisaoBase: (await carregarNoticia(id, { quem }))!.revisao }, { quem, fila: fila() });
    await excluirCategoria({ id: antiga }, { quem });

    const { revisao } = (await carregarNoticia(id, { quem }))!;
    const r = await restaurarVersao({ id, versao: 1, revisaoBase: revisao }, edicaoDe(quem));

    expect(r).toMatchObject({ tipo: "restaurada", semCategoria: true });
    expect((await carregarNoticia(id, { quem }))!.dados.categoriaId).toBeNull();
    expect((await atividadesDe(id)).at(-1)).toMatchObject({ acao: "noticia.restaurar_versao", detalhe: { versao: 1, categoria_removida: antiga } });
  });

  it("notícia: a categoria existe, mas não tem mais Notícias marcado; a versão volta sem ela", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const antiga = await nova(quem, { escopos: ["noticias", "documentos"] });
    const atual = await nova(quem);
    const id = await noticiaPublicada(quem, antiga);
    await trocarCategoriaSemPublicar(quem, id, atual);
    await publicarNoticia({ id, revisaoBase: (await carregarNoticia(id, { quem }))!.revisao }, { quem, fila: fila() });
    // Só a versão antiga usa a categoria: tirar Notícias é permitido.
    await editarCategoria({ id: antiga, nome: (await linha(antiga))!.nome, cor: "azul", escopos: ["documentos"] }, { quem });

    const { revisao } = (await carregarNoticia(id, { quem }))!;
    const r = await restaurarVersao({ id, versao: 1, revisaoBase: revisao }, edicaoDe(quem));

    expect(r).toMatchObject({ tipo: "restaurada", semCategoria: true });
    expect((await carregarNoticia(id, { quem }))!.dados.categoriaId).toBeNull();
    expect((await atividadesDe(id)).at(-1)).toMatchObject({ acao: "noticia.restaurar_versao", detalhe: { versao: 1, categoria_removida: antiga } });
  });

  it("notícia: com a categoria ainda lá, nada muda e não há aviso", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const cat = await nova(quem);
    const id = await noticiaPublicada(quem, cat);
    const { revisao } = (await carregarNoticia(id, { quem }))!;
    const r = await restaurarVersao({ id, versao: 1, revisaoBase: revisao }, edicaoDe(quem));
    expect(r).toMatchObject({ tipo: "restaurada", semCategoria: false });
    expect((await carregarNoticia(id, { quem }))!.dados.categoriaId).toBe(cat);
  });

  it("documento: a versão volta sem categoria, em vez de dar erro", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const antiga = await nova(adm, { escopos: ["documentos"] });
    const atual = await nova(adm, { escopos: ["documentos"] });
    const dados = await documentoCompleto("edital", adm, { categoriaId: antiga });
    const salvo = await documentoSalvo(adm, "edital", dados);
    conteudos.push(salvo.id);
    await publicarDocumento({ id: salvo.id, revisaoBase: 1, confirmoOficial: true }, { quem: adm });
    await salvarRascunhoDocumento({ id: salvo.id, tipo: "edital", revisaoBase: 1, dados: { ...dados, categoriaId: atual } }, edicaoDoDocumento(adm));
    await publicarDocumento({ id: salvo.id, revisaoBase: 2, confirmoOficial: true }, { quem: adm });
    await excluirCategoria({ id: antiga }, { quem: adm });

    const r = await restaurarVersaoDocumento({ id: salvo.id, versao: 1, revisaoBase: 2 }, { quem: adm });

    expect(r).toMatchObject({ tipo: "restaurada", semCategoria: true, documento: { dados: { categoriaId: null } } });
    expect((await atividadesDe(salvo.id)).at(-1)).toMatchObject({ acao: "documento.restaurar_versao", detalhe: { versao: 1, categoria_removida: antiga } });
  });
});
