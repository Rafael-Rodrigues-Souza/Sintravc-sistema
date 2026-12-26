import { randomUUID } from "node:crypto";

import { and, eq, like } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import * as registro from "@/lib/atividade";
import { banco } from "@/lib/db";
import { atividade, pessoaEquipe, sessao, verificacao } from "@/lib/db/schema";
import type { Enviar, Mensagem } from "@/lib/email";
import { PERFIS, SemPermissao, type Perfil } from "@/lib/permissoes";

import { alterarSenha } from "./alterar-senha";
import { auth } from "./auth";
import { PREFIXO_TROCA_DE_APARELHO } from "./desafios";
import { confirmarCodigo, entrar } from "./entrar";
import { abrirLinkDeSenha, pedirNovaSenha } from "./nova-senha";
import { codigoTotp, cookiesDe, criarPessoaDeTeste, type PessoaDeTeste } from "./pessoas-de-teste";
import { conferirSessaoDaEquipe, sessaoRecusada } from "./sessao-da-equipe";

// US45, E98: alterar a própria senha pelo menu da conta.
const SENHA = "senha-certa-123";
const NOVA = "outra-senha-456";
const nova = (atual = SENHA, senha = NOVA) => ({ atual, senha, confirmacao: senha });

async function novaPessoa(perfil: Perfil = "COM") {
  const sufixo = randomUUID().slice(0, 8);
  return criarPessoaDeTeste({ nome: `Conta ${sufixo}`, email: `conta-${sufixo}@sintravc.local`, perfil, senha: SENHA });
}

/** Entra de verdade e devolve os cabeçalhos e a pessoa logada, como a server action a recebe. */
async function logar(p: PessoaDeTeste) {
  const primeira = await entrar({ email: p.email, senha: p.senha });
  if (primeira.tipo !== "precisa_codigo") throw new Error(primeira.tipo);
  const final = await confirmarCodigo({ codigo: await codigoTotp(p.segredoTotp) }, { cabecalhos: new Headers({ cookie: cookiesDe(primeira.cabecalhos) }) });
  if (final.tipo !== "entrou") throw new Error(final.tipo);
  const cabecalhos = new Headers({ cookie: cookiesDe(final.cabecalhos) });
  const logada = await conferirSessaoDaEquipe(cabecalhos);
  if (sessaoRecusada(logada)) throw new Error(logada.motivo);
  return { cabecalhos, logada };
}

function caixaDeSaida() {
  const enviados: Mensagem[] = [];
  const enviar: Enviar = async (mensagem) => {
    enviados.push(mensagem);
    return { idMensagem: String(enviados.length) };
  };
  return { enviados, enviar };
}

const ipNovo = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const lerPessoa = async (id: string) => (await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, id)))[0]!;
const registros = (id: string, acao: string) => banco().select().from(atividade).where(and(eq(atividade.alvoId, id), eq(atividade.acao, acao))).orderBy(atividade.id);
const aSenhaVale = async (p: PessoaDeTeste, senha: string) => (await entrar({ email: p.email, senha }, { enviar: caixaDeSaida().enviar })).tipo === "precisa_codigo";

describe("alterar a senha pelo menu da conta", { timeout: 30_000 }, () => {
  it.each(PERFIS)("%s: troca a senha, mantém esta sessão, encerra as outras, avisa por e-mail e registra", async (perfil) => {
    const p = await novaPessoa(perfil);
    const outra = await logar(p);
    const { cabecalhos, logada } = await logar(p);
    const { enviados, enviar } = caixaDeSaida();

    expect(await alterarSenha(logada, nova(), { cabecalhos, enviar })).toEqual({ tipo: "ok" });

    expect(await auth().api.getSession({ headers: outra.cabecalhos })).toBeNull();
    expect(sessaoRecusada(await conferirSessaoDaEquipe(cabecalhos))).toBe(false);
    expect(enviados.map((m) => [m.para, m.assunto])).toEqual([[p.email, "Sua senha do painel foi alterada"]]);
    expect(await registros(p.id, "acesso.trocar_senha")).toMatchObject([{ atorId: p.id, detalhe: { origem: "menu da conta" } }]);
    expect(await aSenhaVale(p, SENHA)).toBe(false);
    expect(await aSenhaVale(p, NOVA)).toBe(true);
  });

  it("senha atual errada não muda nada e conta uma tentativa", async () => {
    const p = await novaPessoa();
    const outra = await logar(p);
    const { logada } = await logar(p);
    const { enviados, enviar } = caixaDeSaida();
    expect(await alterarSenha(logada, nova("senha-errada-1"), { enviar })).toEqual({ tipo: "errado" });
    expect((await lerPessoa(p.id)).tentativasErradas).toBe(1);
    expect(enviados).toHaveLength(0);
    expect(await auth().api.getSession({ headers: outra.cabecalhos })).not.toBeNull();
    expect(await aSenhaVale(p, SENHA)).toBe(true);
  });

  it("senha fraca e confirmação diferente voltam sem gastar tentativa", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    expect(await alterarSenha(logada, nova("senha-errada-1", "curta1"))).toMatchObject({ tipo: "senha_fraca", faltando: ["minimo"] });
    expect(await alterarSenha(logada, { atual: "senha-errada-1", senha: NOVA, confirmacao: `${NOVA}7` })).toEqual({ tipo: "confirmacao_diferente" });
    expect((await lerPessoa(p.id)).tentativasErradas).toBe(0);
  });

  it("a senha repetida só é avisada a quem acertou a atual, para não servir de adivinhação (RN47)", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    // “Nova” igual à atual, com a atual errada: a resposta é a de senha errada, e conta.
    expect(await alterarSenha(logada, nova("senha-errada-1", SENHA))).toEqual({ tipo: "errado" });
    expect((await lerPessoa(p.id)).tentativasErradas).toBe(1);
    expect(await alterarSenha(logada, nova(SENHA, SENHA))).toEqual({ tipo: "senha_repetida" });
  });

  it("ninguém altera a senha de outra pessoa (RNF01)", async () => {
    const [a, b] = [await novaPessoa("ADM"), await novaPessoa()];
    const { logada } = await logar(a);
    await expect(alterarSenha({ ...logada, id: b.id }, nova())).rejects.toBeInstanceOf(SemPermissao);
    expect(await aSenhaVale(b, SENHA)).toBe(true);
  });
});

describe("o mesmo limite do login (RN05, E92)", { timeout: 60_000 }, () => {
  it("soma com os erros do login, bloqueia na 5ª, avisa por e-mail e mantém a sessão aberta (E98)", async () => {
    const p = await novaPessoa();
    const { cabecalhos, logada } = await logar(p);
    const { enviados, enviar } = caixaDeSaida();
    await entrar({ email: p.email, senha: "senha-errada-1" }, { enviar });
    for (let i = 0; i < 3; i++) expect((await alterarSenha(logada, nova("senha-errada-1"), { enviar })).tipo).toBe("errado");
    expect((await alterarSenha(logada, nova("senha-errada-1"), { enviar })).tipo).toBe("bloqueada");
    expect(enviados.filter((m) => m.para === p.email)).toHaveLength(1);

    // Bloqueada, nem a senha certa troca; a sessão continua, e o login também espera.
    expect((await alterarSenha(logada, nova(), { enviar })).tipo).toBe("bloqueada");
    expect(sessaoRecusada(await conferirSessaoDaEquipe(cabecalhos))).toBe(false);
    expect((await entrar({ email: p.email, senha: SENHA }, { enviar })).tipo).toBe("bloqueada");

    // Passado o prazo, volta a funcionar.
    const depois = new Date(Date.now() + 16 * 60_000);
    expect((await alterarSenha(logada, nova(), { enviar, agora: depois })).tipo).toBe("ok");
  });

  it("trocar a senha não zera os erros: só devolve a própria tentativa", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    for (let i = 0; i < 3; i++) await alterarSenha(logada, nova("senha-errada-1"));
    expect((await alterarSenha(logada, nova(), { enviar: caixaDeSaida().enviar })).tipo).toBe("ok");
    expect((await lerPessoa(p.id)).tentativasErradas).toBe(3);
  });

  it("20 senhas erradas juntas: só 5 são conferidas, com 1 bloqueio e 1 e-mail", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const { enviados, enviar } = caixaDeSaida();
    const { password } = await auth().$context;
    const conferir = vi.spyOn(password, "verify");
    try {
      await Promise.all(Array.from({ length: 20 }, () => alterarSenha(logada, nova("senha-errada-1"), { enviar })));
      expect(conferir).toHaveBeenCalledTimes(5);
    } finally {
      conferir.mockRestore();
    }
    expect((await lerPessoa(p.id)).tentativasErradas).toBe(5);
    expect(await registros(p.id, "acesso.bloquear")).toHaveLength(1);
    expect(enviados.filter((m) => m.para === p.email)).toHaveLength(1);
  });

  it("os erros contam no limite por conexão, e a conexão no limite espera sem contar na conta", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const cabecalhos = new Headers({ "x-forwarded-for": ipNovo() });
    const agora = new Date();
    for (let i = 0; i < 20; i++) {
      await alterarSenha(logada, nova("senha-errada-1"), { cabecalhos, agora });
      await banco().update(pessoaEquipe).set({ tentativasErradas: 0 }).where(eq(pessoaEquipe.id, p.id));
    }
    expect(await alterarSenha(logada, nova(), { cabecalhos, agora })).toMatchObject({ tipo: "limite_ip" });
    expect((await lerPessoa(p.id)).tentativasErradas).toBe(0);
  });
});

describe("o que acaba junto, e o que acontece no meio do caminho", { timeout: 30_000 }, () => {
  it("apaga o desafio do login, a troca de aparelho pendente e vence o link de nova senha", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    await entrar({ email: p.email, senha: SENHA });
    await banco().insert(verificacao).values({
      identificador: `${PREFIXO_TROCA_DE_APARELHO}${p.id}:${logada.sessaoId}`,
      valor: "segredo",
      expiraEm: new Date(Date.now() + 60_000),
    });
    const { enviados, enviar } = caixaDeSaida();
    await pedirNovaSenha({ email: p.email }, { urlSite: "http://localhost:3000", enviar });
    const token = enviados[0]!.texto.match(/\/painel\/nova-senha\/([\w-]+)/)![1]!;

    expect((await alterarSenha(logada, nova(), { enviar })).tipo).toBe("ok");
    expect(await banco().select().from(verificacao).where(eq(verificacao.valor, p.id))).toHaveLength(0);
    expect(await banco().select().from(verificacao).where(like(verificacao.identificador, `${PREFIXO_TROCA_DE_APARELHO}${p.id}%`))).toHaveLength(0);
    expect(await abrirLinkDeSenha(token)).toEqual({ tipo: "invalido" });
  });

  it("desativada, ou com a sessão encerrada, a senha não muda", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    await banco().update(pessoaEquipe).set({ situacao: "desativada" }).where(eq(pessoaEquipe.id, p.id));
    expect(await alterarSenha(logada, nova())).toEqual({ tipo: "sem_sessao" });
    await banco().update(pessoaEquipe).set({ situacao: "ativa" }).where(eq(pessoaEquipe.id, p.id));
    await banco().delete(sessao).where(eq(sessao.id, logada.sessaoId));
    expect(await alterarSenha(logada, nova())).toEqual({ tipo: "sem_sessao" });
    expect(await aSenhaVale(p, SENHA)).toBe(true);
  });

  it("duas abas trocando juntas: só uma vale", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const { enviados, enviar } = caixaDeSaida();
    const senhas = [NOVA, "terceira-senha-789"];
    const r = await Promise.all(senhas.map((s) => alterarSenha(logada, nova(SENHA, s), { enviar })));
    expect(r.map((x) => x.tipo).sort()).toEqual(["errado", "ok"]);
    expect(enviados).toHaveLength(1);
    expect(await aSenhaVale(p, senhas[r.findIndex((x) => x.tipo === "ok")]!)).toBe(true);
  });

  it("se a Atividade falhar, nada muda: nem a senha, nem as sessões, nem o e-mail (T1)", async () => {
    const p = await novaPessoa();
    const outra = await logar(p);
    const { logada } = await logar(p);
    const { enviados, enviar } = caixaDeSaida();
    const espiao = vi.spyOn(registro, "registrarAtividade").mockRejectedValueOnce(new Error("atividade falhou"));
    try {
      await expect(alterarSenha(logada, nova(), { enviar })).rejects.toThrow("atividade falhou");
    } finally {
      espiao.mockRestore();
    }
    expect(enviados).toHaveLength(0);
    expect(await auth().api.getSession({ headers: outra.cabecalhos })).not.toBeNull();
    expect(await aSenhaVale(p, SENHA)).toBe(true);
  });

  it("se o e-mail falhar, a senha trocada vale", async () => {
    const p = await novaPessoa();
    const { logada } = await logar(p);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await alterarSenha(logada, nova(), { enviar: async () => Promise.reject(new Error("SMTP fora")) })).tipo).toBe("ok");
    log.mockRestore();
    expect(await aSenhaVale(p, NOVA)).toBe(true);
  });
});
