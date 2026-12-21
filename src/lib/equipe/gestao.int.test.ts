import { randomUUID } from "node:crypto";

import { and, eq, inArray, ne } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import { confirmarCodigo, entrar } from "@/lib/acesso/entrar";
import { codigoTotp, cookiesDe, criarPessoaDeTeste } from "@/lib/acesso/pessoas-de-teste";
import { banco } from "@/lib/db";
import { atividade, convite, duasEtapas, pessoaEquipe, servico, servicoResponsavel, sessao, tokenSenha } from "@/lib/db/schema";
import type { Mensagem } from "@/lib/email";
import type { Perfil } from "@/lib/permissoes";
import { armazenamentoEmMemoria } from "@/testes/armazenamento-memoria";
import { erroDe } from "@/testes/erro-de";

import { convidarPessoa, reenviarConvite } from "./convite";
import {
  cancelarConvite,
  desativarAcesso,
  editarAcesso,
  enviarLinkDeNovaSenha,
  ErroEquipe,
  reativarAcesso,
  redefinirDuasEtapas,
} from "./gestao";

const URL_SITE = "http://localhost:3000";
const SENHA = "rodoviario2026";
const servicosCriados: string[] = [];

afterAll(async () => {
  if (servicosCriados.length) await banco().delete(servico).where(inArray(servico.id, servicosCriados));
});

/** Uma pessoa ativa, com senha e duas etapas de verdade. */
async function pessoaAtiva(perfil: Perfil = "COM", nome = `Pessoa ${randomUUID().slice(0, 6)}`) {
  const sufixo = randomUUID().slice(0, 8);
  return criarPessoaDeTeste({ nome, email: `gestao-${sufixo}@sintravc.local`, perfil, senha: SENHA });
}

/** Um ADM só no banco, para fazer as ações (a permissão é da server action). */
async function adm(nome = `ADM ${randomUUID().slice(0, 6)}`) {
  const [linha] = await banco()
    .insert(pessoaEquipe)
    .values({ nome, email: `adm-${randomUUID()}@sintravc.local`, perfil: "ADM", situacao: "ativa" })
    .returning({ id: pessoaEquipe.id, nome: pessoaEquipe.nome, perfil: pessoaEquipe.perfil });
  return linha!;
}

/** Entra de verdade e devolve o cookie da sessão. */
async function entrarCom(p: { email: string; segredoTotp: string }) {
  const primeira = await entrar({ email: p.email, senha: SENHA });
  if (primeira.tipo !== "precisa_codigo") return primeira.tipo;
  const final = await confirmarCodigo(
    { codigo: await codigoTotp(p.segredoTotp) },
    { cabecalhos: new Headers({ cookie: cookiesDe(primeira.cabecalhos) }) },
  );
  return final.tipo;
}

async function servicoCom(pessoaId: string, nome = `Serviço ${randomUUID().slice(0, 6)}`) {
  const criador = (await adm()).id;
  const [s] = await banco()
    .insert(servico)
    .values({ nome, icone: "scale", duracaoMin: 30, criadoPor: criador, atualizadoPor: criador })
    .returning({ id: servico.id });
  servicosCriados.push(s!.id);
  await banco().insert(servicoResponsavel).values({ servicoId: s!.id, pessoaId });
  return nome;
}

async function acoesDe(pessoaId: string) {
  return banco()
    .select({ acao: atividade.acao, atorId: atividade.atorId, motivo: atividade.motivo, detalhe: atividade.detalhe })
    .from(atividade)
    .where(eq(atividade.alvoId, pessoaId))
    .orderBy(atividade.id);
}

async function situacaoDe(pessoaId: string) {
  const [p] = await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, pessoaId));
  return p;
}

const naoEnvia = async () => ({ idMensagem: "" });

describe("RN50 · mínimo de administradores gerais ativos (E65)", () => {
  // Deixa só os ADMs gerais deste teste ativos; os de outros arquivos voltam no fim.
  let afastados: string[] = [];
  beforeEach(async () => {
    const outros = await banco()
      .update(pessoaEquipe)
      .set({ situacao: "desativada" })
      .where(and(eq(pessoaEquipe.perfil, "ADM"), eq(pessoaEquipe.situacao, "ativa")))
      .returning({ id: pessoaEquipe.id });
    afastados = outros.map((o) => o.id);
  });
  afterEach(async () => {
    if (afastados.length) await banco().update(pessoaEquipe).set({ situacao: "ativa" }).where(inArray(pessoaEquipe.id, afastados));
  });

  it("com 2 ADMs gerais e 1 ADM Comunicação ativos, não desativa nem tira o perfil de um ADM geral", async () => {
    const a = await adm("Mariana Souza");
    const b = await adm("Roberto Andrade");
    const admCom = await adm();
    await banco().update(pessoaEquipe).set({ perfil: "ADM_COM" }).where(eq(pessoaEquipe.id, admCom.id));

    const desativar = await erroDe(desativarAcesso(b.id, { motivo: "saiu" }, { quem: a }));
    expect(desativar).toBeInstanceOf(ErroEquipe);
    expect((desativar as Error).message).toContain("pelo menos 2 administradores gerais ativos");

    const editar = await erroDe(editarAcesso(b.id, { nome: b.nome, perfil: "COM" }, { quem: a }));
    expect(editar).toBeInstanceOf(ErroEquipe);
    expect((await situacaoDe(b.id))).toMatchObject({ situacao: "ativa", perfil: "ADM" });
    expect(await acoesDe(b.id)).toEqual([]);
  });

  it("com 3 ADMs gerais ativos, desativa um", async () => {
    const a = await adm();
    const b = await adm();
    await adm();
    await desativarAcesso(b.id, { motivo: "saiu da diretoria" }, { quem: a });
    expect((await situacaoDe(b.id))?.situacao).toBe("desativada");
  });

  it("duas desativações cruzadas ao mesmo tempo: uma passa, a outra recebe a regra, e não um erro do banco", async () => {
    const a = await adm();
    const b = await adm();
    await adm();
    const resultados = await Promise.allSettled([
      desativarAcesso(b.id, { motivo: "teste" }, { quem: a }),
      desativarAcesso(a.id, { motivo: "teste" }, { quem: b }),
    ]);
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const recusada = resultados.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(recusada.reason).toBeInstanceOf(ErroEquipe);
    expect(recusada.reason.message).toContain("pelo menos 2 administradores gerais ativos");
  });
});

describe("desativarAcesso e reativarAcesso (RF76, N5, E41)", () => {
  it("desativa: sai na hora, sai dos serviços, o link de senha aberto vence e a Atividade guarda quem fez", async () => {
    const quem = await adm();
    const paulo = await pessoaAtiva("ATD", "Paulo Mendes");
    expect(await entrarCom(paulo)).toBe("entrou");
    const nome = await servicoCom(paulo.id);
    await banco().insert(tokenSenha).values({
      sujeito: "equipe",
      sujeitoId: paulo.id,
      tokenHash: randomUUID(),
      expiraEm: new Date(Date.now() + 3_600_000),
    });

    expect(await desativarAcesso(paulo.id, { motivo: "  saiu da empresa  " }, { quem })).toEqual({ servicosRemovidos: [nome] });

    expect((await situacaoDe(paulo.id))?.situacao).toBe("desativada");
    expect(await banco().select().from(sessao).where(eq(sessao.pessoaId, paulo.id))).toEqual([]);
    expect(await banco().select().from(servicoResponsavel).where(eq(servicoResponsavel.pessoaId, paulo.id))).toEqual([]);
    const [token] = await banco().select().from(tokenSenha).where(eq(tokenSenha.sujeitoId, paulo.id));
    expect(token!.expiraEm.getTime()).toBeLessThanOrEqual(Date.now());
    expect((await acoesDe(paulo.id)).filter((a) => a.acao.startsWith("equipe."))).toEqual([
      { acao: "equipe.desativar", atorId: quem.id, motivo: "saiu da empresa", detalhe: { perfil: "ATD", servicosRemovidos: [nome] } },
    ]);
    expect(await entrarCom(paulo)).toBe("invalido");
  });

  it("desativar apaga a foto de perfil, no banco e no armazenamento, e anota na Atividade (E78)", async () => {
    const quem = await adm();
    const p = await pessoaAtiva();
    const { armazenamento, objetos } = armazenamentoEmMemoria();
    const chave = `perfil/${p.id}-abc123.webp`;
    await armazenamento.enviar({ chave, conteudo: new Uint8Array([1, 2, 3]), tipo: "image/webp" });
    await banco().update(pessoaEquipe).set({ imagem: chave }).where(eq(pessoaEquipe.id, p.id));

    await desativarAcesso(p.id, { motivo: "saiu" }, { quem, armazenamento });

    expect((await situacaoDe(p.id))?.imagem).toBeNull();
    expect(objetos.has(chave)).toBe(false);
    const [desativou] = (await acoesDe(p.id)).filter((a) => a.acao === "equipe.desativar");
    expect(desativou?.detalhe).toMatchObject({ fotoApagada: true });
  });

  it("o motivo é obrigatório", async () => {
    const quem = await adm();
    const p = await pessoaAtiva();
    expect(await erroDe(desativarAcesso(p.id, { motivo: "   " }, { quem }))).toMatchObject({ campo: "motivo" });
  });

  it("reativa: entra com a senha e as duas etapas de antes, e não volta aos serviços", async () => {
    const quem = await adm();
    const paulo = await pessoaAtiva("ATD");
    await servicoCom(paulo.id);
    await desativarAcesso(paulo.id, { motivo: "férias" }, { quem });

    await reativarAcesso(paulo.id, { quem });

    expect((await situacaoDe(paulo.id))?.situacao).toBe("ativa");
    expect(await entrarCom(paulo)).toBe("entrou");
    expect(await banco().select().from(servicoResponsavel).where(eq(servicoResponsavel.pessoaId, paulo.id))).toEqual([]);
    expect((await acoesDe(paulo.id)).map((a) => a.acao)).toContain("equipe.reativar");
  });

  it("cada ação só vale para a situação certa", async () => {
    const quem = await adm();
    const ativa = await pessoaAtiva();
    const { pessoaId: pendente } = await convidarPessoa(
      { nome: "Pendente", email: `pendente-${randomUUID()}@sintravc.local`, perfil: "COM" },
      { quem, urlSite: URL_SITE, enviar: naoEnvia },
    );
    const desativada = await pessoaAtiva();
    await desativarAcesso(desativada.id, { motivo: "x" }, { quem });

    for (const id of [pendente, desativada.id]) {
      expect(await erroDe(desativarAcesso(id, { motivo: "x" }, { quem }))).toBeInstanceOf(ErroEquipe);
      expect(await erroDe(redefinirDuasEtapas(id, { motivo: "x" }, { quem, urlSite: URL_SITE, enviar: naoEnvia }))).toBeInstanceOf(ErroEquipe);
      expect(await erroDe(enviarLinkDeNovaSenha(id, { quem, urlSite: URL_SITE, enviar: naoEnvia }))).toBeInstanceOf(ErroEquipe);
    }
    for (const id of [ativa.id, pendente]) {
      expect(await erroDe(reativarAcesso(id, { quem }))).toBeInstanceOf(ErroEquipe);
    }
    for (const id of [ativa.id, desativada.id]) {
      expect(await erroDe(cancelarConvite(id, { quem }))).toBeInstanceOf(ErroEquipe);
      expect(await erroDe(reenviarConvite(id, { quem, urlSite: URL_SITE, enviar: naoEnvia }))).toMatchObject({ name: "ErroConvite" });
    }
    expect(await erroDe(editarAcesso(desativada.id, { nome: "Outro", perfil: "COM" }, { quem }))).toBeInstanceOf(ErroEquipe);
  });

  it("ninguém age sobre o próprio acesso", async () => {
    const quem = await adm();
    expect(await erroDe(desativarAcesso(quem.id, { motivo: "x" }, { quem }))).toBeInstanceOf(ErroEquipe);
    expect(await erroDe(editarAcesso(quem.id, { nome: "Eu", perfil: "COM" }, { quem }))).toBeInstanceOf(ErroEquipe);
    expect(await erroDe(redefinirDuasEtapas(quem.id, { motivo: "x" }, { quem, urlSite: URL_SITE }))).toBeInstanceOf(ErroEquipe);
    expect(await erroDe(enviarLinkDeNovaSenha(quem.id, { quem, urlSite: URL_SITE }))).toBeInstanceOf(ErroEquipe);
  });
});

describe("editarAcesso (RF51, E41)", () => {
  it("quem passa de COM ou ATD para um perfil de administração sai e entra de novo, com o código (E91)", async () => {
    const quem = await adm();
    for (const [antes, depois] of [["COM", "ADM"], ["ATD", "ADM_ATD"], ["COM", "ADM_COM"]] as const) {
      const p = await pessoaAtiva(antes);
      expect(await entrarCom(p)).toBe("entrou");
      await editarAcesso(p.id, { nome: p.nome, perfil: depois }, { quem });
      expect(await banco().select().from(sessao).where(eq(sessao.pessoaId, p.id))).toHaveLength(0);
    }
  });

  it("as outras mudanças de nome e perfil não encerram a sessão", async () => {
    const quem = await adm();
    for (const [antes, depois] of [["COM", "ATD"], ["ADM_COM", "COM"], ["ADM_COM", "ADM_ATD"], ["COM", "COM"]] as const) {
      const p = await pessoaAtiva(antes);
      expect(await entrarCom(p)).toBe("entrou");
      await editarAcesso(p.id, { nome: `${p.nome} Silva`, perfil: depois }, { quem });
      expect(await banco().select().from(sessao).where(eq(sessao.pessoaId, p.id))).toHaveLength(1);
    }
  });

  it("muda nome e perfil; quem sai do Atendimento sai dos serviços; a Atividade guarda o antes e o depois", async () => {
    const quem = await adm();
    const ana = await pessoaAtiva("ATD", "Ana Lima");
    const nome = await servicoCom(ana.id);

    expect(await editarAcesso(ana.id, { nome: " Ana Lima Souza ", perfil: "COM" }, { quem })).toEqual({
      mudou: true,
      servicosRemovidos: [nome],
    });
    expect(await situacaoDe(ana.id)).toMatchObject({ nome: "Ana Lima Souza", perfil: "COM", email: ana.email });
    expect(await banco().select().from(servicoResponsavel).where(eq(servicoResponsavel.pessoaId, ana.id))).toEqual([]);
    const [registro] = (await acoesDe(ana.id)).filter((a) => a.acao === "equipe.editar");
    expect(registro).toMatchObject({
      atorId: quem.id,
      detalhe: { antes: { nome: "Ana Lima", perfil: "ATD" }, depois: { nome: "Ana Lima Souza", perfil: "COM" }, servicosRemovidos: [nome] },
    });
  });

  it("sem mudança, não grava nem registra", async () => {
    const quem = await adm();
    const p = await pessoaAtiva("COM", "Sem Mudança");
    expect(await editarAcesso(p.id, { nome: "Sem Mudança", perfil: "COM" }, { quem })).toEqual({ mudou: false, servicosRemovidos: [] });
    expect((await acoesDe(p.id)).filter((a) => a.acao === "equipe.editar")).toEqual([]);
  });

  it("recusa perfil que não abre área na fase e nome vazio", async () => {
    const quem = await adm();
    const p = await pessoaAtiva();
    expect(await erroDe(editarAcesso(p.id, { nome: "X", perfil: "ATD" }, { quem, fase: 0 }))).toMatchObject({ campo: "perfil" });
    expect(await erroDe(editarAcesso(p.id, { nome: "X", perfil: "CHEFE" }, { quem }))).toMatchObject({ campo: "perfil" });
    expect(await erroDe(editarAcesso(p.id, { nome: "  ", perfil: "COM" }, { quem }))).toMatchObject({ campo: "nome" });
  });
});

describe("redefinirDuasEtapas (RN49, CA-US43.1, CA-US43.2)", () => {
  it("os códigos e o segredo deixam de valer, as sessões caem, a Atividade guarda o motivo e o M05 sai", async () => {
    const quem = { ...(await adm("Mariana Souza")), perfil: "ADM" as const };
    const carlos = await pessoaAtiva("COM", "Carlos Ribeiro");
    expect(await entrarCom(carlos)).toBe("entrou");
    const enviados: Mensagem[] = [];

    await redefinirDuasEtapas(
      carlos.id,
      { motivo: " Perdeu o celular e os códigos " },
      { quem, urlSite: URL_SITE, enviar: async (m) => (enviados.push(m), { idMensagem: "" }) },
    );

    expect(await situacaoDe(carlos.id)).toMatchObject({ situacao: "ativa", duasEtapasAtivas: false });
    expect(await banco().select().from(duasEtapas).where(eq(duasEtapas.pessoaId, carlos.id))).toEqual([]);
    expect(await banco().select().from(sessao).where(eq(sessao.pessoaId, carlos.id))).toEqual([]);
    expect((await acoesDe(carlos.id)).filter((a) => a.acao === "equipe.redefinir_duas_etapas")).toEqual([
      { acao: "equipe.redefinir_duas_etapas", atorId: quem.id, motivo: "Perdeu o celular e os códigos", detalhe: {} },
    ]);
    expect(enviados).toHaveLength(1);
    expect(enviados[0]!.para).toBe(carlos.email);
    expect(enviados[0]!.texto).toContain("Mariana Souza (Administrador geral)");
    expect(enviados[0]!.texto).toContain("Perdeu o celular e os códigos");
  });

  it("sem motivo, não redefine (CA-US43.2)", async () => {
    const quem = await adm();
    const p = await pessoaAtiva();
    expect(await erroDe(redefinirDuasEtapas(p.id, { motivo: "" }, { quem, urlSite: URL_SITE, enviar: naoEnvia }))).toMatchObject({
      campo: "motivo",
    });
    expect((await situacaoDe(p.id))?.duasEtapasAtivas).toBe(true);
  });

  it("vale mesmo que o e-mail falhe", async () => {
    const quem = await adm();
    const p = await pessoaAtiva();
    await redefinirDuasEtapas(p.id, { motivo: "x" }, {
      quem,
      urlSite: URL_SITE,
      enviar: async () => {
        throw new Error("SMTP fora");
      },
    });
    expect((await situacaoDe(p.id))?.duasEtapasAtivas).toBe(false);
  });
});

describe("enviarLinkDeNovaSenha (RF76)", () => {
  it("envia o link com o ADM na Atividade e, no mesmo minuto, avisa que é preciso esperar", async () => {
    const quem = await adm();
    const p = await pessoaAtiva();
    const enviados: Mensagem[] = [];
    const enviar = async (m: Mensagem) => (enviados.push(m), { idMensagem: "" });

    await enviarLinkDeNovaSenha(p.id, { quem, urlSite: URL_SITE, enviar });
    expect(enviados[0]!.texto).toContain("/painel/nova-senha/");
    expect((await acoesDe(p.id)).filter((a) => a.acao === "acesso.pedir_nova_senha")).toMatchObject([
      { atorId: quem.id, detalhe: { origem: "equipe" } },
    ]);

    expect(await erroDe(enviarLinkDeNovaSenha(p.id, { quem, urlSite: URL_SITE, enviar }))).toMatchObject({
      message: expect.stringContaining("menos de 1 minuto"),
    });
  });
});

describe("cancelarConvite (P11)", () => {
  it("apaga a pessoa pendente, tira dos serviços, registra e libera o e-mail", async () => {
    const quem = await adm();
    const email = `cancelar-${randomUUID()}@sintravc.local`;
    const { pessoaId } = await convidarPessoa({ nome: "Paulo Pendente", email, perfil: "ATD" }, { quem, urlSite: URL_SITE, enviar: naoEnvia });
    const nome = await servicoCom(pessoaId);

    expect(await cancelarConvite(pessoaId, { quem })).toEqual({ servicosRemovidos: [nome] });

    expect(await situacaoDe(pessoaId)).toBeUndefined();
    expect(await banco().select().from(convite).where(eq(convite.pessoaId, pessoaId))).toEqual([]);
    expect((await acoesDe(pessoaId)).map((a) => a.acao)).toEqual(["convite.enviar", "convite.cancelar"]);
    expect((await acoesDe(pessoaId))[1]).toMatchObject({ atorId: quem.id, detalhe: { email, perfil: "ATD", servicosRemovidos: [nome] } });

    await convidarPessoa({ nome: "Paulo de novo", email, perfil: "COM" }, { quem, urlSite: URL_SITE, enviar: naoEnvia });
    expect(await banco().select().from(pessoaEquipe).where(and(eq(pessoaEquipe.email, email), ne(pessoaEquipe.id, pessoaId)))).toHaveLength(1);
  });
});
