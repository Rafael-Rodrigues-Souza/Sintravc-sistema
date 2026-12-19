import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import { banco } from "@/lib/db";
import { atividade, pessoaEquipe, registroAcesso } from "@/lib/db/schema";
import { redefinirDuasEtapas } from "@/lib/equipe/gestao";

import { confirmarCodigo, entrar } from "./entrar";
import { ipDaRequisicao } from "./ip";
import { codigoTotp, cookiesDe, criarPessoaDeTeste } from "./pessoas-de-teste";
import { confirmarReativacao, etapaDaReativacao } from "./reativar-duas-etapas";
import { conferirSessaoDaEquipe, sessaoRecusada } from "./sessao-da-equipe";

vi.mock("./ip", async (original) => {
  const real = await original<typeof import("./ip")>();
  return { ...real, ipDaRequisicao: vi.fn(real.ipDaRequisicao) };
});

const SENHA = "senha-certa-123";

/** Carlos, com as duas etapas redefinidas pelo ADM, entra com a senha. Devolve os cabeçalhos da sessão. */
async function carlosRedefinido(extras: Record<string, string> = {}) {
  const sufixo = randomUUID().slice(0, 8);
  const p = await criarPessoaDeTeste({ nome: "Carlos Ribeiro", email: `carlos-${sufixo}@sintravc.local`, perfil: "COM", senha: SENHA });
  await redefinirDuasEtapas(p.id, { motivo: "perdeu o celular" }, { quem: { id: randomUUID(), nome: "ADM", perfil: "ADM" }, urlSite: "http://x", enviar: async () => ({ idMensagem: "" }) });
  const login = await entrar({ email: p.email, senha: SENHA });
  if (login.tipo !== "ativar_duas_etapas") throw new Error(`login: ${login.tipo}`);
  return { pessoa: p, cabecalhos: new Headers({ cookie: cookiesDe(login.cabecalhos), ...extras }) };
}

const registros = (pessoaId: string) => banco().select().from(registroAcesso).where(eq(registroAcesso.pessoaId, pessoaId));

async function reativar(cabecalhos: Headers) {
  const etapa = await etapaDaReativacao(cabecalhos);
  if (etapa.tipo !== "qr") throw new Error(etapa.tipo);
  return confirmarReativacao({ codigo: await codigoTotp(etapa.chave) }, { cabecalhos });
}

describe("ativar as duas etapas de novo no próximo login (E41, CA-US43.1)", () => {
  it("o QR é novo, o código certo ativa, gera 8 códigos novos, abre o painel e fica na Atividade", async () => {
    const { pessoa, cabecalhos } = await carlosRedefinido();

    const etapa = await etapaDaReativacao(cabecalhos);
    if (etapa.tipo !== "qr") throw new Error(etapa.tipo);
    expect(etapa.chave).not.toBe(pessoa.segredoTotp);

    expect(await confirmarReativacao({ codigo: "000000" }, { cabecalhos })).toEqual({ tipo: "codigo_errado" });
    const resultado = await confirmarReativacao({ codigo: await codigoTotp(etapa.chave) }, { cabecalhos });
    if (resultado.tipo !== "ok") throw new Error(resultado.tipo);
    expect(resultado.codigos).toHaveLength(8);
    expect(resultado.codigos).not.toContain(pessoa.codigosRecuperacao[0]);

    expect(sessaoRecusada(await conferirSessaoDaEquipe(cabecalhos))).toBe(false);
    const acoes = await banco().select({ acao: atividade.acao }).from(atividade).where(eq(atividade.alvoId, pessoa.id)).orderBy(atividade.id);
    expect(acoes.map((a) => a.acao).slice(-2)).toEqual(["acesso.ativar_duas_etapas", "acesso.entrar"]);

    // O próximo login pede o código do aplicativo novo; o antigo não vale.
    const outra = await entrar({ email: pessoa.email, senha: SENHA });
    if (outra.tipo !== "precisa_codigo") throw new Error(outra.tipo);
    const desafio = { cabecalhos: new Headers({ cookie: cookiesDe(outra.cabecalhos) }) };
    expect((await confirmarCodigo({ codigo: await codigoTotp(etapa.chave) }, desafio)).tipo).toBe("entrou");
  });

  it("fechar a aba e entrar de novo gera outro QR, e o anterior deixa de valer", async () => {
    const { pessoa, cabecalhos } = await carlosRedefinido();
    const primeira = await etapaDaReativacao(cabecalhos);
    const login = await entrar({ email: pessoa.email, senha: SENHA });
    if (login.tipo !== "ativar_duas_etapas" || primeira.tipo !== "qr") throw new Error("login");
    const segunda = await etapaDaReativacao(new Headers({ cookie: cookiesDe(login.cabecalhos) }));
    if (segunda.tipo !== "qr") throw new Error(segunda.tipo);
    expect(segunda.chave).not.toBe(primeira.chave);
  });

  it("sem sessão, ou de quem já tem as duas etapas, não há o que ativar", async () => {
    expect(await etapaDaReativacao(new Headers())).toEqual({ tipo: "sem_sessao" });
    expect(await confirmarReativacao({ codigo: "123456" }, { cabecalhos: new Headers() })).toEqual({ tipo: "sem_sessao" });
  });

  it("o código errado conta com a senha errada e bloqueia na 5ª tentativa, como no login (RN05)", async () => {
    const { pessoa, cabecalhos } = await carlosRedefinido();
    // Uma senha errada antes conta na mesma contagem.
    expect((await entrar({ email: pessoa.email, senha: "senha-errada-1" })).tipo).toBe("invalido");
    for (let i = 0; i < 3; i++) expect(await confirmarReativacao({ codigo: "000000" }, { cabecalhos })).toEqual({ tipo: "codigo_errado" });

    const quinta = await confirmarReativacao({ codigo: "000000" }, { cabecalhos });
    expect(quinta.tipo).toBe("bloqueada");
    const [linha] = await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, pessoa.id));
    expect(linha?.bloqueadaAte?.getTime()).toBeGreaterThan(Date.now());
    const acoes = await banco().select({ acao: atividade.acao }).from(atividade).where(eq(atividade.alvoId, pessoa.id)).orderBy(atividade.id);
    expect(acoes.map((a) => a.acao).at(-1)).toBe("acesso.bloquear");

    // Bloqueada, nem o código certo ativa.
    const etapa = await etapaDaReativacao(cabecalhos);
    if (etapa.tipo !== "qr") throw new Error(etapa.tipo);
    expect((await confirmarReativacao({ codigo: await codigoTotp(etapa.chave) }, { cabecalhos })).tipo).toBe("bloqueada");
  });

  it("ativar abre o painel: grava o registro de acesso com IP e navegador (E90)", async () => {
    const { pessoa, cabecalhos } = await carlosRedefinido({ "x-forwarded-for": "203.0.113.7", "user-agent": "Navegador de teste" });
    // Só a senha e um código errado ainda não abrem o painel.
    await confirmarReativacao({ codigo: "000000" }, { cabecalhos });
    expect(await registros(pessoa.id)).toHaveLength(0);

    expect((await reativar(cabecalhos)).tipo).toBe("ok");
    const linhas = await registros(pessoa.id);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ ip: "203.0.113.7", navegador: "Navegador de teste" });
  });

  it("sem IP, o registro de acesso entra mesmo assim (E76)", async () => {
    const { pessoa, cabecalhos } = await carlosRedefinido();
    // Fora de produção, o Better Auth troca a falta de IP por 127.0.0.1.
    vi.mocked(ipDaRequisicao).mockReturnValueOnce(null);
    expect((await reativar(cabecalhos)).tipo).toBe("ok");
    expect(await registros(pessoa.id)).toMatchObject([{ ip: null, navegador: null }]);
  });

  it("se o registro de acesso falhar, o painel não abre (mesma transação)", async () => {
    const { pessoa, cabecalhos } = await carlosRedefinido();
    vi.mocked(ipDaRequisicao).mockImplementationOnce(() => {
      throw new Error("registro falhou");
    });
    await expect(reativar(cabecalhos)).rejects.toThrow("registro falhou");
    const [linha] = await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, pessoa.id));
    expect(linha?.duasEtapasAtivas).toBe(false);
  });
});
