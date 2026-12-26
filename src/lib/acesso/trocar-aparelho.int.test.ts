import { randomUUID } from "node:crypto";

import { and, eq, like } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import * as registro from "@/lib/atividade";
import { banco } from "@/lib/db";
import { atividade, duasEtapas, pessoaEquipe, sessao, verificacao } from "@/lib/db/schema";
import type { Enviar, Mensagem } from "@/lib/email";
import { desativarAcesso, reativarAcesso, redefinirDuasEtapas } from "@/lib/equipe/gestao";
import { PERFIS, SemPermissao, type Perfil } from "@/lib/permissoes";

import { alterarSenha } from "./alterar-senha";
import { auth } from "./auth";
import { PREFIXO_TROCA_DE_APARELHO } from "./desafios";
import { confirmarCodigo, entrar } from "./entrar";
import { codigoTotp, cookiesDe, criarPessoaDeTeste, type PessoaDeTeste } from "./pessoas-de-teste";
import { conferirSessaoDaEquipe, sessaoRecusada, type PessoaLogada } from "./sessao-da-equipe";
import { cancelarTrocaDeAparelho, comecarTrocaDeAparelho, concluirTrocaDeAparelho, MINUTOS_PARA_TROCAR } from "./trocar-aparelho";

// US45, E98: trocar o aparelho das duas etapas pelo menu da conta.
const SENHA = "senha-certa-123";

async function novaPessoa(perfil: Perfil = "COM") {
  const sufixo = randomUUID().slice(0, 8);
  return criarPessoaDeTeste({ nome: `Aparelho ${sufixo}`, email: `aparelho-${sufixo}@sintravc.local`, perfil, senha: SENHA });
}

const semEnviar: Enviar = async () => ({ idMensagem: "1" });

function caixaDeSaida() {
  const enviados: Mensagem[] = [];
  const enviar: Enviar = async (mensagem) => {
    enviados.push(mensagem);
    return { idMensagem: String(enviados.length) };
  };
  return { enviados, enviar };
}

/** Entra com a senha e um código, e devolve o resultado do código. */
async function entrarCom(p: PessoaDeTeste, codigo: string, tipo: "app" | "recuperacao" = "app") {
  const primeira = await entrar({ email: p.email, senha: SENHA }, { enviar: semEnviar });
  if (primeira.tipo !== "precisa_codigo") throw new Error(primeira.tipo);
  return confirmarCodigo({ codigo, tipo }, { cabecalhos: new Headers({ cookie: cookiesDe(primeira.cabecalhos) }), enviar: semEnviar });
}

async function logar(p: PessoaDeTeste, segredo = p.segredoTotp) {
  const final = await entrarCom(p, await codigoTotp(segredo));
  if (final.tipo !== "entrou") throw new Error(final.tipo);
  const cabecalhos = new Headers({ cookie: cookiesDe(final.cabecalhos) });
  const logada = await conferirSessaoDaEquipe(cabecalhos);
  if (sessaoRecusada(logada)) throw new Error(logada.motivo);
  return { cabecalhos, logada };
}

/** O passo 1 com tudo certo. A chave é o segredo do aparelho novo. */
async function comecar(p: PessoaDeTeste, logada: PessoaLogada) {
  const r = await comecarTrocaDeAparelho(logada, { senha: SENHA, codigo: await codigoTotp(p.segredoTotp), tipo: "app" }, { enviar: semEnviar });
  if (r.tipo !== "ok") throw new Error(r.tipo);
  return r;
}

const concluir = async (logada: PessoaLogada, chave: string) => concluirTrocaDeAparelho(logada, { codigo: await codigoTotp(chave) }, { enviar: semEnviar });
/** Um código que não é o de agora, nem o de antes ou o de depois. */
async function codigoErrado(segredo: string) {
  const certo = Number(await codigoTotp(segredo));
  return String((certo + 123_457) % 1_000_000).padStart(6, "0");
}
const lerPessoa = async (id: string) => (await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, id)))[0]!;
const lerDuasEtapas = async (id: string) => (await banco().select().from(duasEtapas).where(eq(duasEtapas.pessoaId, id)))[0];
const pedidos = (id: string) => banco().select().from(verificacao).where(like(verificacao.identificador, `${PREFIXO_TROCA_DE_APARELHO}${id}:%`));
const registros = (id: string) =>
  banco().select().from(atividade).where(and(eq(atividade.alvoId, id), eq(atividade.acao, "acesso.trocar_aparelho"))).orderBy(atividade.id);
const quemADM = (adm: PessoaDeTeste) => ({ id: adm.id, nome: adm.nome, tipo: "equipe" as const, perfil: "ADM" as const });

describe("trocar o aparelho das duas etapas", { timeout: 60_000 }, () => {
  it.each(PERFIS)("%s: o antigo vale até o código do novo; depois só o novo, com códigos novos", async (perfil) => {
    const p = await novaPessoa(perfil);
    const outra = await logar(p);
    const { cabecalhos, logada } = await logar(p);
    const { enviados, enviar } = caixaDeSaida();

    const { chave, uri } = await comecar(p, logada);
    expect(uri).toContain(encodeURIComponent(p.email));
    // No meio do caminho, nada mudou: o aparelho antigo entra, e o novo não.
    expect((await entrarCom(p, await codigoTotp(chave))).tipo).toBe("invalido");
    expect((await entrarCom(p, await codigoTotp(p.segredoTotp))).tipo).toBe("entrou");

    const r = await concluirTrocaDeAparelho(logada, { codigo: await codigoTotp(chave) }, { cabecalhos, enviar });
    if (r.tipo !== "ok") throw new Error(r.tipo);
    expect(r.codigos).toHaveLength(8);

    expect(sessaoRecusada(await conferirSessaoDaEquipe(cabecalhos))).toBe(false);
    expect(await auth().api.getSession({ headers: outra.cabecalhos })).toBeNull();
    expect(await pedidos(p.id)).toHaveLength(0);
    expect((await entrarCom(p, await codigoTotp(p.segredoTotp))).tipo).toBe("invalido");
    expect((await entrarCom(p, p.codigosRecuperacao[0]!, "recuperacao")).tipo).toBe("invalido");
    expect((await entrarCom(p, await codigoTotp(chave))).tipo).toBe("entrou");
    expect((await entrarCom(p, r.codigos[0]!, "recuperacao")).tipo).toBe("entrou");

    expect(enviados.map((m) => [m.para, m.assunto])).toEqual([[p.email, "O aparelho das duas etapas da sua conta foi trocado"]]);
    const linhas = await registros(p.id);
    expect(linhas).toMatchObject([{ atorId: p.id, detalhe: { metodo: "aplicativo" } }]);
    // Nem o segredo nem os códigos vão para a Atividade ou para o e-mail.
    for (const texto of [JSON.stringify(linhas), JSON.stringify(enviados)]) {
      for (const segredo of [chave, ...r.codigos]) expect(texto).not.toContain(segredo);
    }
  });

  it("com um código de recuperação: desistir não gasta o código, e concluir troca todos", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const comecarComCodigo = () => comecarTrocaDeAparelho(logada, { senha: SENHA, codigo: p.codigosRecuperacao[0]!, tipo: "recuperacao" });
    expect((await comecarComCodigo()).tipo).toBe("ok");
    await cancelarTrocaDeAparelho(logada);
    const r = await comecarComCodigo();
    if (r.tipo !== "ok") throw new Error(r.tipo);
    expect((await concluir(logada, r.chave)).tipo).toBe("ok");
    expect(await registros(p.id)).toMatchObject([{ detalhe: { metodo: "codigo_recuperacao" } }]);
    expect((await entrarCom(p, p.codigosRecuperacao[1]!, "recuperacao")).tipo).toBe("invalido");
  });

  it("o segredo pendente fica criptografado, por 10 minutos", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const agora = new Date();
    const r = await comecarTrocaDeAparelho(logada, { senha: SENHA, codigo: await codigoTotp(p.segredoTotp), tipo: "app" }, { agora });
    if (r.tipo !== "ok") throw new Error(r.tipo);
    const [pedido] = await pedidos(p.id);
    const { base32 } = await import("@better-auth/utils/base32");
    expect(pedido!.valor).not.toContain(r.chave);
    expect(pedido!.valor).not.toContain(new TextDecoder().decode(base32.decode(r.chave)));

    const depois = new Date(agora.getTime() + MINUTOS_PARA_TROCAR * 60_000);
    expect(await concluirTrocaDeAparelho(logada, { codigo: await codigoTotp(r.chave) }, { agora: depois })).toEqual({ tipo: "pedido_vencido" });
    expect((await lerPessoa(p.id)).tentativasErradas).toBe(0);
  });

  it("ninguém troca o aparelho de outra pessoa (RNF01)", async () => {
    const [a, b] = [await novaPessoa("ADM"), await novaPessoa()];
    const alheia = { ...(await logar(a)).logada, id: b.id };
    await expect(comecarTrocaDeAparelho(alheia, { senha: SENHA, codigo: await codigoTotp(b.segredoTotp), tipo: "app" })).rejects.toBeInstanceOf(SemPermissao);
    await expect(concluirTrocaDeAparelho(alheia, { codigo: "123456" })).rejects.toBeInstanceOf(SemPermissao);
    await expect(cancelarTrocaDeAparelho(alheia)).rejects.toBeInstanceOf(SemPermissao);
  });
});

describe("o pedido pendente", { timeout: 60_000 }, () => {
  it("só vale na sessão que pediu", async () => {
    const p = await novaPessoa();
    const outra = await logar(p);
    const { logada } = await logar(p);
    const { chave } = await comecar(p, logada);
    expect(await concluir(outra.logada, chave)).toEqual({ tipo: "pedido_vencido" });
    expect((await concluir(logada, chave)).tipo).toBe("ok");
  });

  it("dois começos ao mesmo tempo, em sessões diferentes: fica um só, e só o QR code dele vale", async () => {
    const p = await novaPessoa();
    const sessoes = [(await logar(p)).logada, (await logar(p)).logada];
    const qrs = await Promise.all(sessoes.map((s) => comecar(p, s)));
    const guardados = await pedidos(p.id);
    expect(guardados).toHaveLength(1);
    const vale = sessoes.findIndex((s) => guardados[0]!.identificador.endsWith(s.sessaoId));
    expect(await concluir(sessoes[1 - vale]!, qrs[1 - vale]!.chave)).toEqual({ tipo: "pedido_vencido" });
    expect((await concluir(sessoes[vale]!, qrs[vale]!.chave)).tipo).toBe("ok");
  });

  it("dois começos ao mesmo tempo, na mesma sessão: fica um só, e um dos QR codes conclui", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const qrs = await Promise.all([comecar(p, logada), comecar(p, logada)]);
    expect(await pedidos(p.id)).toHaveLength(1);
    const tipos = [];
    for (const { chave } of qrs) tipos.push((await concluir(logada, chave)).tipo);
    expect(tipos.filter((t) => t === "ok")).toHaveLength(1);
  });

  it("começar de novo troca o QR code: o anterior deixa de valer", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const primeiro = await comecar(p, logada);
    const segundo = await comecar(p, logada);
    expect(await concluir(logada, primeiro.chave)).toEqual({ tipo: "errado" });
    expect((await concluir(logada, segundo.chave)).tipo).toBe("ok");
  });

  it("desistir apaga na hora, e o aparelho antigo continua valendo", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const { chave } = await comecar(p, logada);
    await cancelarTrocaDeAparelho(logada);
    expect(await pedidos(p.id)).toHaveLength(0);
    expect(await concluir(logada, chave)).toEqual({ tipo: "pedido_vencido" });
    expect((await entrarCom(p, await codigoTotp(p.segredoTotp))).tipo).toBe("entrou");
  });

  it("alterar a senha apaga o pedido", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const { chave } = await comecar(p, logada);
    expect((await alterarSenha(logada, { atual: SENHA, senha: "outra-senha-456", confirmacao: "outra-senha-456" }, { enviar: semEnviar })).tipo).toBe("ok");
    expect(await pedidos(p.id)).toHaveLength(0);
    expect(await concluir(logada, chave)).toEqual({ tipo: "pedido_vencido" });
  });

  it("confirmar duas vezes ao mesmo tempo troca uma vez só", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const { chave } = await comecar(p, logada);
    const r = await Promise.all([concluir(logada, chave), concluir(logada, chave)]);
    expect(r.map((x) => x.tipo).sort()).toEqual(["ok", "pedido_vencido"]);
    expect(await registros(p.id)).toHaveLength(1);
    const valida = r.find((x) => x.tipo === "ok");
    expect((await entrarCom(p, valida?.tipo === "ok" ? valida.codigos[0]! : "", "recuperacao")).tipo).toBe("entrou");
  });
});

describe("o ADM age com o QR code aberto", { timeout: 60_000 }, () => {
  /** O ADM age depois de o código novo ser conferido e antes da transação final: a troca não vale. */
  async function concluirComOAdmNoMeio(p: PessoaDeTeste, logada: PessoaLogada, chave: string, agir: () => Promise<unknown>) {
    const codigos = await import("./codigos-recuperacao");
    const original = codigos.criarCodigosRecuperacao;
    const espiao = vi.spyOn(codigos, "criarCodigosRecuperacao").mockImplementationOnce(async () => {
      await agir();
      return original();
    });
    try {
      const r = await concluir(logada, chave);
      expect(espiao).toHaveBeenCalledTimes(1);
      return r;
    } finally {
      espiao.mockRestore();
    }
  }

  it("desativou a pessoa: a troca não vale, e o segredo antigo fica", async () => {
    const [adm, p] = [await novaPessoa("ADM"), await novaPessoa()];
    const { logada } = await logar(p);
    const antes = await lerDuasEtapas(p.id);
    const { chave } = await comecar(p, logada);
    const r = await concluirComOAdmNoMeio(p, logada, chave, () => desativarAcesso(p.id, { motivo: "Saiu do sindicato" }, { quem: quemADM(adm) }));
    expect(r).toEqual({ tipo: "sem_sessao" });
    expect(await lerDuasEtapas(p.id)).toEqual(antes);
    expect(await registros(p.id)).toHaveLength(0);
    // Reativada, o QR code de antes não volta a valer.
    await reativarAcesso(p.id, { quem: quemADM(adm) });
    expect(await pedidos(p.id)).toHaveLength(0);
  });

  it("redefiniu as duas etapas: a troca não vale, e a pessoa continua sem elas", async () => {
    const [adm, p] = [await novaPessoa("ADM"), await novaPessoa()];
    const { logada } = await logar(p);
    const { chave } = await comecar(p, logada);
    const r = await concluirComOAdmNoMeio(p, logada, chave, () =>
      redefinirDuasEtapas(p.id, { motivo: "Celular perdido" }, { quem: quemADM(adm), enviar: semEnviar, urlSite: "http://localhost:3000" }),
    );
    expect(r).toEqual({ tipo: "sem_sessao" });
    expect(await lerDuasEtapas(p.id)).toBeUndefined();
    expect((await lerPessoa(p.id)).duasEtapasAtivas).toBe(false);
    expect(await pedidos(p.id)).toHaveLength(0);
  });

  // Cada condição sozinha: o ADM muda várias coisas juntas, e uma esconderia a falta da outra.
  it.each([
    ["só desativada", (p: PessoaDeTeste) => banco().update(pessoaEquipe).set({ situacao: "desativada" }).where(eq(pessoaEquipe.id, p.id))],
    ["só sem as duas etapas", (p: PessoaDeTeste) => banco().update(pessoaEquipe).set({ duasEtapasAtivas: false }).where(eq(pessoaEquipe.id, p.id))],
    ["só sem a sessão", (p: PessoaDeTeste) => banco().delete(sessao).where(eq(sessao.pessoaId, p.id))],
  ])("%s: não começa nem conclui", async (_, mudar) => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const antes = await lerDuasEtapas(p.id);
    const { chave } = await comecar(p, logada);
    await mudar(p);
    expect(await concluir(logada, chave)).toEqual({ tipo: "sem_sessao" });
    expect(await comecarTrocaDeAparelho(logada, { senha: SENHA, codigo: await codigoTotp(p.segredoTotp), tipo: "app" })).toEqual({ tipo: "sem_sessao" });
    expect(await lerDuasEtapas(p.id)).toEqual(antes);
  });
});

describe("o mesmo limite do login (RN05, E92)", { timeout: 60_000 }, () => {
  it("senha ou código errado: a mesma resposta, uma tentativa cada, e nada fica pendente", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const certo = await codigoTotp(p.segredoTotp);
    const tentativas = [
      { senha: "senha-errada-1", codigo: certo, tipo: "app" },
      { senha: SENHA, codigo: await codigoErrado(p.segredoTotp), tipo: "app" },
      { senha: SENHA, codigo: "AAAAA-AAAAA", tipo: "recuperacao" },
    ] as const;
    for (const [i, dados] of tentativas.entries()) {
      expect(await comecarTrocaDeAparelho(logada, dados)).toEqual({ tipo: "errado" });
      expect((await lerPessoa(p.id)).tentativasErradas).toBe(i + 1);
    }
    expect(await pedidos(p.id)).toHaveLength(0);
  });

  it("o código errado do aparelho novo conta, bloqueia na 5ª e mantém a sessão; depois do prazo do bloqueio, recomeça", async () => {
    const p = await novaPessoa();
    const { cabecalhos, logada } = await logar(p);
    const { enviados, enviar } = caixaDeSaida();
    const { chave } = await comecar(p, logada);
    const errado = await codigoErrado(chave);
    for (let i = 0; i < 4; i++) expect((await concluirTrocaDeAparelho(logada, { codigo: errado }, { enviar })).tipo).toBe("errado");
    expect((await concluirTrocaDeAparelho(logada, { codigo: errado }, { enviar })).tipo).toBe("bloqueada");
    expect((await concluir(logada, chave)).tipo).toBe("bloqueada");
    expect(enviados.filter((m) => m.para === p.email)).toHaveLength(1);
    expect(sessaoRecusada(await conferirSessaoDaEquipe(cabecalhos))).toBe(false);
    const depois = new Date(Date.now() + 16 * 60_000);
    expect(await concluirTrocaDeAparelho(logada, { codigo: await codigoTotp(chave) }, { agora: depois })).toEqual({ tipo: "pedido_vencido" });
  });

  it("20 começos errados juntos: só 5 senhas são conferidas", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const { password } = await auth().$context;
    const conferir = vi.spyOn(password, "verify");
    try {
      await Promise.all(
        Array.from({ length: 20 }, () => comecarTrocaDeAparelho(logada, { senha: "senha-errada-1", codigo: "000000", tipo: "app" }, { enviar: semEnviar })),
      );
      expect(conferir).toHaveBeenCalledTimes(5);
    } finally {
      conferir.mockRestore();
    }
  });

  it("os erros contam no limite por conexão", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const { chave } = await comecar(p, logada);
    const errado = await codigoErrado(chave);
    const cabecalhos = new Headers({ "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}` });
    for (let i = 0; i < 20; i++) {
      await concluirTrocaDeAparelho(logada, { codigo: errado }, { cabecalhos, enviar: semEnviar });
      await banco().update(pessoaEquipe).set({ tentativasErradas: 0 }).where(eq(pessoaEquipe.id, p.id));
    }
    expect(await concluirTrocaDeAparelho(logada, { codigo: await codigoTotp(chave) }, { cabecalhos })).toMatchObject({ tipo: "limite_ip" });
  });
});

describe("falhas no fim da troca", { timeout: 60_000 }, () => {
  it("se a Atividade falhar, nada muda: o aparelho, os códigos, as sessões e o pedido ficam (T1)", async () => {
    const p = await novaPessoa();
    const outra = await logar(p);
    const { logada } = await logar(p);
    const { enviados, enviar } = caixaDeSaida();
    const { chave } = await comecar(p, logada);
    const antes = await lerDuasEtapas(p.id);
    const espiao = vi.spyOn(registro, "registrarAtividade").mockRejectedValueOnce(new Error("atividade falhou"));
    try {
      await expect(concluirTrocaDeAparelho(logada, { codigo: await codigoTotp(chave) }, { enviar })).rejects.toThrow("atividade falhou");
    } finally {
      espiao.mockRestore();
    }
    expect(enviados).toHaveLength(0);
    expect(await lerDuasEtapas(p.id)).toEqual(antes);
    expect(await auth().api.getSession({ headers: outra.cabecalhos })).not.toBeNull();
    // O mesmo QR code ainda conclui.
    expect((await concluir(logada, chave)).tipo).toBe("ok");
  });

  it("se o e-mail falhar, a troca vale", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const { chave } = await comecar(p, logada);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await concluirTrocaDeAparelho(logada, { codigo: await codigoTotp(chave) }, { enviar: async () => Promise.reject(new Error("SMTP fora")) });
    log.mockRestore();
    expect(r.tipo).toBe("ok");
    expect((await entrarCom(p, await codigoTotp(chave))).tipo).toBe("entrou");
  });
});
