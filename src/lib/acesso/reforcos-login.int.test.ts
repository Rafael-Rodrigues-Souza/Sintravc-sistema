import { randomUUID } from "node:crypto";

import { and, eq, like, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import { banco } from "@/lib/db";
import { atividade, pessoaEquipe, sessao, tokenSenha, verificacao } from "@/lib/db/schema";
import type { Enviar, Mensagem } from "@/lib/email";
import { desativarAcesso, redefinirDuasEtapas } from "@/lib/equipe/gestao";

import { auth } from "./auth";
import { confirmarCodigo, entrar } from "./entrar";
import { pedirNovaSenha, trocarSenhaPeloLink } from "./nova-senha";
import { confirmarReativacao, etapaDaReativacao } from "./reativar-duas-etapas";
import { armazenamentoEmMemoria } from "@/testes/armazenamento-memoria";

import { codigoTotp, cookiesDe, criarPessoaDeTeste, type PessoaDeTeste } from "./pessoas-de-teste";

// Reforços da auditoria de 18/12/2026 (#151, E92). Cada teste falhou antes da correção.
const URL_SITE = "http://localhost:3000";
const MINUTO = 60_000;

async function novaPessoa(perfil: "ADM" | "COM" = "COM"): Promise<PessoaDeTeste> {
  const sufixo = randomUUID().slice(0, 8);
  return criarPessoaDeTeste({ nome: `Reforço ${sufixo}`, email: `reforco-${sufixo}@sintravc.local`, perfil, senha: "senha-certa-123" });
}

function caixaDeSaida() {
  const enviados: Mensagem[] = [];
  const enviar: Enviar = async (mensagem) => {
    enviados.push(mensagem);
    return { idMensagem: String(enviados.length) };
  };
  return { enviados, enviar };
}

/** Um IP só deste teste, para o limite por IP de um teste não pegar outro. */
const ipNovo = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;

/** Senha certa: o cookie do desafio das duas etapas. */
async function abrirDesafio(p: PessoaDeTeste) {
  const r = await entrar({ email: p.email, senha: p.senha });
  if (r.tipo !== "precisa_codigo") throw new Error(`esperava o desafio, veio ${r.tipo}`);
  return cookiesDe(r.cabecalhos);
}

const lerPessoa = async (id: string) => (await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, id)))[0]!;
const bloqueios = (id: string) =>
  banco().select().from(atividade).where(and(eq(atividade.alvoId, id), eq(atividade.acao, "acesso.bloquear")));
const desafiosDe = (id: string) =>
  banco().select().from(verificacao).where(and(eq(verificacao.valor, id), like(verificacao.identificador, "2fa-%")));

describe("2. tentativas ao mesmo tempo não passam do limite (RN05)", () => {
  it("20 senhas erradas juntas: no máximo 5 contam, 1 bloqueio e 1 e-mail para cada destino", async () => {
    const p = await novaPessoa();
    const { enviados, enviar } = caixaDeSaida();
    await Promise.all(Array.from({ length: 20 }, () => entrar({ email: p.email, senha: "senha-errada-1" }, { enviar })));
    expect((await lerPessoa(p.id)).tentativasErradas).toBe(5);
    expect(await bloqueios(p.id)).toHaveLength(1);
    expect(enviados.filter((m) => m.para === p.email)).toHaveLength(1);
  });

  it("20 códigos errados juntos no mesmo desafio: no máximo 5 contam e 1 bloqueio", async () => {
    const p = await novaPessoa();
    const cookie = await abrirDesafio(p);
    await Promise.all(Array.from({ length: 20 }, () => confirmarCodigo({ codigo: "000000" }, { cabecalhos: new Headers({ cookie }), enviar: caixaDeSaida().enviar })));
    expect((await lerPessoa(p.id)).tentativasErradas).toBeLessThanOrEqual(5);
    expect((await bloqueios(p.id)).length).toBeLessThanOrEqual(1);
  });
});

// Cada login confere uma senha: 20 em sequência passam dos 5 s padrão.
describe("3. limite de erros por IP", { timeout: 60_000 }, () => {
  it("depois de 20 erros do mesmo IP em contas diferentes, esse IP espera, sem contar na conta certa", async () => {
    const ip = ipNovo();
    const agora = new Date();
    const cabecalhos = new Headers({ "x-forwarded-for": ip });
    const contas = await Promise.all(Array.from({ length: 5 }, () => novaPessoa()));
    for (const conta of contas) for (let i = 0; i < 4; i++) await entrar({ email: conta.email, senha: "senha-errada-1" }, { cabecalhos, agora });

    const alvo = await novaPessoa();
    const r = await entrar({ email: alvo.email, senha: alvo.senha }, { cabecalhos, agora });
    expect(r).toMatchObject({ tipo: "limite_ip" });
    expect((await lerPessoa(alvo.id)).tentativasErradas).toBe(0);

    // De outro IP, a pessoa entra normalmente; e o mesmo IP volta depois de 15 minutos.
    expect((await entrar({ email: alvo.email, senha: alvo.senha }, { cabecalhos: new Headers({ "x-forwarded-for": ipNovo() }), agora })).tipo).toBe("precisa_codigo");
    expect((await entrar({ email: alvo.email, senha: alvo.senha }, { cabecalhos, agora: new Date(agora.getTime() + 15 * MINUTO) })).tipo).toBe("precisa_codigo");
  });

  it("o código errado também conta no limite do IP", async () => {
    const ip = ipNovo();
    const p = await novaPessoa();
    const outra = await novaPessoa();
    for (let i = 0; i < 4; i++) {
      const cookie = await abrirDesafio(p);
      await confirmarCodigo({ codigo: "000000" }, { cabecalhos: new Headers({ cookie, "x-forwarded-for": ip }) });
      await entrar({ email: outra.email, senha: "senha-errada-1" }, { cabecalhos: new Headers({ "x-forwarded-for": ip }) });
      await banco().update(pessoaEquipe).set({ tentativasErradas: 0 }).where(eq(pessoaEquipe.id, p.id));
      await banco().update(pessoaEquipe).set({ tentativasErradas: 0 }).where(eq(pessoaEquipe.id, outra.id));
    }
    for (let i = 0; i < 12; i++) await entrar({ email: outra.email, senha: "senha-errada-1" }, { cabecalhos: new Headers({ "x-forwarded-for": ip }) }).then(() =>
      banco().update(pessoaEquipe).set({ tentativasErradas: 0, bloqueadaAte: null }).where(eq(pessoaEquipe.id, outra.id)),
    );
    expect((await entrar({ email: p.email, senha: p.senha }, { cabecalhos: new Headers({ "x-forwarded-for": ip }) })).tipo).toBe("limite_ip");
  });
});

describe("6. desafios pendentes acabam junto com a senha, a conta ou as duas etapas", () => {
  it("trocar a senha pelo link apaga o desafio aberto com a senha antiga", async () => {
    const p = await novaPessoa();
    const cookie = await abrirDesafio(p);
    const { enviados, enviar } = caixaDeSaida();
    await pedirNovaSenha({ email: p.email }, { urlSite: URL_SITE, enviar });
    const token = enviados[0]!.texto.match(/\/painel\/nova-senha\/([\w-]+)/)![1]!;
    expect((await trocarSenhaPeloLink({ token, senha: "outra-senha-456", confirmacao: "outra-senha-456" }, { enviar })).tipo).toBe("ok");

    expect(await desafiosDe(p.id)).toHaveLength(0);
    expect(await confirmarCodigo({ codigo: await codigoTotp(p.segredoTotp) }, { cabecalhos: new Headers({ cookie }) })).toEqual({ tipo: "desafio_vencido" });
  });

  it("desativar e redefinir as duas etapas apagam o desafio aberto", async () => {
    const [quem] = await banco().select().from(pessoaEquipe).where(and(eq(pessoaEquipe.perfil, "ADM"), eq(pessoaEquipe.situacao, "ativa"))).limit(1);
    const adm = quem ?? (await novaPessoa("ADM"));
    const gestor = { id: adm.id, nome: adm.nome, perfil: "ADM" as const };

    const desativada = await novaPessoa();
    await abrirDesafio(desativada);
    await desativarAcesso(desativada.id, { motivo: "teste do desafio" }, { quem: gestor, armazenamento: armazenamentoEmMemoria().armazenamento });
    expect(await desafiosDe(desativada.id)).toHaveLength(0);

    const redefinida = await novaPessoa();
    await abrirDesafio(redefinida);
    await redefinirDuasEtapas(redefinida.id, { motivo: "teste do desafio" }, { quem: gestor, urlSite: URL_SITE, enviar: caixaDeSaida().enviar });
    expect(await desafiosDe(redefinida.id)).toHaveLength(0);
  });
});

describe("4. o tempo de resposta não conta quem tem acesso", () => {
  it("e-mail que não existe, pendente e desativada também conferem uma senha", async () => {
    const { password } = await auth().$context;
    const conferir = vi.spyOn(password, "verify");
    try {
      const desativada = await novaPessoa();
      await banco().update(pessoaEquipe).set({ situacao: "desativada" }).where(eq(pessoaEquipe.id, desativada.id));
      const pendente = await novaPessoa();
      await banco().update(pessoaEquipe).set({ situacao: "pendente" }).where(eq(pessoaEquipe.id, pendente.id));

      for (const email of [`ninguem-${randomUUID()}@sintravc.local`, desativada.email, pendente.email]) {
        conferir.mockClear();
        expect((await entrar({ email, senha: "senha-errada-1" })).tipo).toBe("invalido");
        expect(conferir, email).toHaveBeenCalledTimes(1);
      }
    } finally {
      conferir.mockRestore();
    }
  });
});

describe("5. ativar as duas etapas de novo encerra as outras sessões (E41)", () => {
  it("a sessão aberta com a senha em outro aparelho não vira sessão do painel", async () => {
    const p = await novaPessoa();
    const quem = { id: randomUUID(), nome: "ADM", perfil: "ADM" as const };
    await redefinirDuasEtapas(p.id, { motivo: "perdeu o celular" }, { quem, urlSite: URL_SITE, enviar: caixaDeSaida().enviar });
    const sessoes = [];
    for (let i = 0; i < 2; i++) {
      const login = await entrar({ email: p.email, senha: p.senha });
      if (login.tipo !== "ativar_duas_etapas") throw new Error(login.tipo);
      sessoes.push(new Headers({ cookie: cookiesDe(login.cabecalhos) }));
    }
    const etapa = await etapaDaReativacao(sessoes[0]!);
    if (etapa.tipo !== "qr") throw new Error(etapa.tipo);
    expect((await confirmarReativacao({ codigo: await codigoTotp(etapa.chave) }, { cabecalhos: sessoes[0]! })).tipo).toBe("ok");

    expect(await banco().select().from(sessao).where(eq(sessao.pessoaId, p.id))).toHaveLength(1);
    expect(await auth().api.getSession({ headers: sessoes[1]! })).toBeNull();
  });

  it("20 códigos errados juntos na ativação: no máximo 5 contam e 1 bloqueio", async () => {
    const p = await novaPessoa();
    const quem = { id: randomUUID(), nome: "ADM", perfil: "ADM" as const };
    await redefinirDuasEtapas(p.id, { motivo: "perdeu o celular" }, { quem, urlSite: URL_SITE, enviar: caixaDeSaida().enviar });
    const login = await entrar({ email: p.email, senha: p.senha });
    if (login.tipo !== "ativar_duas_etapas") throw new Error(login.tipo);
    const cabecalhos = new Headers({ cookie: cookiesDe(login.cabecalhos) });
    const { enviar } = caixaDeSaida();
    await Promise.all(Array.from({ length: 20 }, () => confirmarReativacao({ codigo: "000000" }, { cabecalhos, enviar })));
    expect((await lerPessoa(p.id)).tentativasErradas).toBe(5);
    expect(await bloqueios(p.id)).toHaveLength(1);
  });
});

describe("7. a senha nova pelo link só vale para quem continua ativa", () => {
  it("desativada no meio da troca, a senha não muda", async () => {
    const p = await novaPessoa();
    const { enviados, enviar } = caixaDeSaida();
    await pedirNovaSenha({ email: p.email }, { urlSite: URL_SITE, enviar });
    const token = enviados[0]!.texto.match(/\/painel\/nova-senha\/([\w-]+)/)![1]!;

    // O ADM desativa enquanto a troca está a caminho: segura a linha da pessoa e espera a troca chegar nela.
    let troca: Promise<{ tipo: string }> | undefined;
    await banco().transaction(async (tx) => {
      await tx.select().from(pessoaEquipe).where(eq(pessoaEquipe.id, p.id)).for("update");
      troca = trocarSenhaPeloLink({ token, senha: "outra-senha-456", confirmacao: "outra-senha-456" }, { enviar });
      await vi.waitFor(
        async () => {
          const [espera] = await banco().execute<{ n: number }>(sql`select count(*)::int as n from pg_locks where not granted`);
          if (!espera || espera.n < 1) throw new Error("a troca ainda não esperou");
        },
        { timeout: 10_000, interval: 50 },
      );
      await tx.update(pessoaEquipe).set({ situacao: "desativada" }).where(eq(pessoaEquipe.id, p.id));
    });
    expect((await troca!).tipo).toBe("invalido");
    const [link] = await banco().select().from(tokenSenha).where(eq(tokenSenha.sujeitoId, p.id));
    expect(link?.usadoEm).toBeNull();
  });
});

describe("8. pedidos de nova senha ao mesmo tempo mandam um link só", () => {
  it("5 pedidos juntos: 1 enviado, 4 esperam", async () => {
    const p = await novaPessoa();
    const { enviados, enviar } = caixaDeSaida();
    const resultados = await Promise.all(Array.from({ length: 5 }, () => pedirNovaSenha({ email: p.email }, { urlSite: URL_SITE, enviar })));
    expect(resultados.sort()).toEqual(["aguarde", "aguarde", "aguarde", "aguarde", "enviado"]);
    expect(enviados).toHaveLength(1);
  });
});
