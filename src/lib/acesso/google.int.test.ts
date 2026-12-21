import { randomUUID } from "node:crypto";

import { count, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import { banco } from "@/lib/db";
import { atividade, contaLogin, pessoaEquipe, registroAcesso, sessao } from "@/lib/db/schema";
import { desativarAcesso, redefinirDuasEtapas } from "@/lib/equipe/gestao";
import type { Perfil } from "@/lib/permissoes";
import { codigoDoGoogle } from "@/testes/google";
import "@/testes/google-falso.mjs";

import { confirmarCodigo, entrar } from "./entrar";
import { enderecoDoGoogle, voltarDoGoogle } from "./google";
import { codigoTotp, cookiesDe, criarPessoaDeTeste, type PessoaDeTeste } from "./pessoas-de-teste";
import { confirmarReativacao, etapaDaReativacao } from "./reativar-duas-etapas";
import * as registrar from "./registrar-entrada";
import { conferirSessaoDaEquipe } from "./sessao-da-equipe";

vi.mock("./registrar-entrada", async (original) => {
  const modulo = await original<typeof import("./registrar-entrada")>();
  return { ...modulo, registrarEntrada: vi.fn(modulo.registrarEntrada) };
});

const SENHA = "senha-certa-123";
const RECUSADO = { tipo: "recusado" };

function novaPessoa(perfil: Perfil = "COM"): Promise<PessoaDeTeste> {
  const sufixo = randomUUID().slice(0, 8);
  return criarPessoaDeTeste({ nome: `Google ${sufixo}`, email: `google-${sufixo}@sintravc.local`, perfil, senha: SENHA });
}

/** Vai ao Google e volta com esta conta, no mesmo navegador. */
async function peloGoogle(conta: Parameters<typeof codigoDoGoogle>[0], extras: Record<string, string> = {}, voltar?: string) {
  const ida = await enderecoDoGoogle({ voltar });
  const state = new URL(ida.url).searchParams.get("state")!;
  return voltarDoGoogle(
    { state, code: codigoDoGoogle(conta) },
    { cabecalhos: new Headers({ ...extras, cookie: cookiesDe(ida.cabecalhos) }) },
  );
}

const sessoesDe = (id: string) => banco().select().from(sessao).where(eq(sessao.pessoaId, id));
const contasDe = (id: string) => banco().select().from(contaLogin).where(eq(contaLogin.pessoaId, id));
const mudar = (id: string, dados: Partial<typeof pessoaEquipe.$inferInsert>) =>
  banco().update(pessoaEquipe).set(dados).where(eq(pessoaEquipe.id, id));
const entradasDe = async (id: string) =>
  (await banco().select().from(atividade).where(eq(atividade.alvoId, id)).orderBy(atividade.id)).filter((a) => a.acao === "acesso.entrar");

async function umAdm() {
  const p = await novaPessoa("ADM");
  return { id: p.id, nome: p.nome, perfil: "ADM" as const };
}

describe("ida ao Google (E91)", () => {
  it("pede só openid e email, e a pessoa sempre escolhe a conta", async () => {
    const parametros = new URL((await enderecoDoGoogle()).url).searchParams;
    expect(parametros.get("scope")).toBe("openid email");
    expect(parametros.get("prompt")).toBe("select_account");
    expect(parametros.has("include_granted_scopes")).toBe(false);
    expect(parametros.get("redirect_uri")).toBe("http://localhost:3000/api/acesso/callback/google");
  });
});

describe("duas etapas depois do Google (E91)", () => {
  it.each(["ADM", "ADM_COM", "ADM_ATD"] as const)("%s não entra só com o Google: precisa do código do sistema", async (perfil) => {
    const p = await novaPessoa(perfil);
    const volta = await peloGoogle(p, {}, "/painel/equipe");
    expect(volta).toMatchObject({ tipo: "precisa_codigo", voltar: "/painel/equipe" });
    expect(await sessoesDe(p.id)).toHaveLength(0);
    expect(await entradasDe(p.id)).toHaveLength(0);
    if (volta.tipo !== "precisa_codigo") return;

    // Os cookies da volta sozinhos não abrem o painel.
    const cabecalhos = new Headers({ cookie: cookiesDe(volta.cabecalhos) });
    expect(await conferirSessaoDaEquipe(cabecalhos)).toMatchObject({ motivo: "sem_sessao" });

    const final = await confirmarCodigo({ codigo: await codigoTotp(p.segredoTotp) }, { cabecalhos });
    expect(final.tipo).toBe("entrou");
    expect(await sessoesDe(p.id)).toHaveLength(1);
    expect((await entradasDe(p.id))[0]!.detalhe).toMatchObject({ metodo: "aplicativo", primeiraEtapa: "google" });
  });

  it("código errado depois do Google conta e bloqueia na 5ª vez (RN05)", async () => {
    const p = await novaPessoa("ADM");
    const volta = await peloGoogle(p);
    if (volta.tipo !== "precisa_codigo") throw new Error(volta.tipo);
    const cabecalhos = new Headers({ cookie: cookiesDe(volta.cabecalhos) });
    const enviar = async () => ({ idMensagem: "" });
    const certo = await codigoTotp(p.segredoTotp);
    const errado = certo === "000000" ? "111111" : "000000";
    let ultimo;
    for (let i = 0; i < 5; i++) ultimo = await confirmarCodigo({ codigo: errado }, { cabecalhos, enviar });
    expect(ultimo?.tipo).toBe("bloqueada");
    expect(await peloGoogle(p)).toEqual(RECUSADO);
  });

  it.each(["COM", "ATD"] as const)("%s entra só com o Google, com sessão, Atividade e registro de acesso", async (perfil) => {
    const p = await novaPessoa(perfil);
    await mudar(p.id, { tentativasErradas: 3 });
    const volta = await peloGoogle(
      { ...p, email: p.email.toUpperCase() },
      { "x-forwarded-for": "203.0.113.7", "user-agent": "Navegador de teste" },
      "/painel/perfil",
    );
    expect(volta).toMatchObject({ tipo: "entrou", pessoaId: p.id, voltar: "/painel/perfil" });
    if (volta.tipo !== "entrou") return;

    expect(await conferirSessaoDaEquipe(new Headers({ cookie: cookiesDe(volta.cabecalhos) }))).toMatchObject({ id: p.id });
    expect((await entradasDe(p.id)).map((a) => a.detalhe)).toEqual([{ metodo: "google", navegador: "Navegador de teste" }]);
    expect(await banco().select().from(registroAcesso).where(eq(registroAcesso.pessoaId, p.id))).toMatchObject([
      { ip: "203.0.113.7", navegador: "Navegador de teste" },
    ]);
    const [linha] = await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, p.id));
    expect(linha).toMatchObject({ nome: p.nome, email: p.email, imagem: null, tentativasErradas: 0 });
    expect(linha!.ultimoAcesso).toBeInstanceOf(Date);
  });

  it("se o registro de acesso falhar, não sobra sessão", async () => {
    const p = await novaPessoa("COM");
    vi.mocked(registrar.registrarEntrada).mockRejectedValueOnce(new Error("falhou"));
    await expect(peloGoogle(p)).rejects.toThrow("falhou");
    expect(await sessoesDe(p.id)).toHaveLength(0);
  });
});

describe("a conta do Google no banco (LGPD)", () => {
  it("guarda só o identificador, sem nenhum token, também na segunda entrada", async () => {
    const p = await novaPessoa("COM");
    await peloGoogle(p);
    await peloGoogle(p);
    const google = (await contasDe(p.id)).filter((c) => c.provedor === "google");
    expect(google).toMatchObject([
      { idNoProvedor: `google-${p.email}`, tokenAcesso: null, tokenRenovacao: null, tokenId: null, tokenAcessoExpiraEm: null },
    ]);
  });
});

describe("todo o resto recebe a mesma recusa (E91)", () => {
  it("e-mail desconhecido não cria pessoa, conta nem sessão", async () => {
    const contar = async () => [
      (await banco().select({ n: count() }).from(pessoaEquipe))[0]!.n,
      (await banco().select({ n: count() }).from(contaLogin))[0]!.n,
      (await banco().select({ n: count() }).from(sessao))[0]!.n,
    ];
    const antes = await contar();
    expect(await peloGoogle({ email: `ninguem-${randomUUID()}@gmail.com` })).toEqual(RECUSADO);
    expect(await contar()).toEqual(antes);
  });

  it.each([
    ["pendente", { situacao: "pendente" }],
    ["desativada", { situacao: "desativada" }],
    ["bloqueada", { bloqueadaAte: new Date(Date.now() + 10 * 60_000) }],
    ["com o e-mail ainda não confirmado no sistema", { emailVerificado: false }],
  ] as const)("pessoa %s, na primeira vez e com a conta já ligada", async (_caso, dados) => {
    const nova = await novaPessoa("COM");
    await mudar(nova.id, dados);
    expect(await peloGoogle(nova)).toEqual(RECUSADO);
    expect(await sessoesDe(nova.id)).toHaveLength(0);
    expect(await contasDe(nova.id)).toHaveLength(1); // só a da senha

    const ligada = await novaPessoa("COM");
    expect((await peloGoogle(ligada)).tipo).toBe("entrou");
    await banco().delete(sessao).where(eq(sessao.pessoaId, ligada.id));
    await mudar(ligada.id, dados);
    expect(await peloGoogle(ligada)).toEqual(RECUSADO);
    expect(await sessoesDe(ligada.id)).toHaveLength(0);
  });

  it("e-mail que o Google não confirmou, na primeira vez e com a conta já ligada", async () => {
    const p = await novaPessoa("COM");
    expect(await peloGoogle({ email: p.email, confirmado: false })).toEqual(RECUSADO);
    expect(await contasDe(p.id)).toHaveLength(1);
    expect((await peloGoogle(p)).tipo).toBe("entrou");
    expect(await peloGoogle({ email: p.email, confirmado: false })).toEqual(RECUSADO);
  });

  it("conta já ligada cujo e-mail no Google mudou", async () => {
    const p = await novaPessoa("COM");
    await peloGoogle({ email: p.email, sub: `fixo-${p.id}` });
    expect(await peloGoogle({ email: `outro-${p.email}`, sub: `fixo-${p.id}` })).toEqual(RECUSADO);
  });

  it("cancelar no Google, código recusado por ele ou volta sem o pedido deste navegador", async () => {
    const p = await novaPessoa("COM");
    const ida = await enderecoDoGoogle();
    const state = new URL(ida.url).searchParams.get("state")!;
    // Outro navegador, sem o cookie do pedido (login forçado por um link).
    expect(await voltarDoGoogle({ state, code: codigoDoGoogle(p) })).toEqual(RECUSADO);
    expect(await voltarDoGoogle({})).toEqual(RECUSADO);

    for (const consulta of [{ error: "access_denied" }, { code: "recusado" }] as Record<string, string>[]) {
      const outra = await enderecoDoGoogle();
      expect(
        await voltarDoGoogle(
          { state: new URL(outra.url).searchParams.get("state")!, ...consulta },
          { cabecalhos: new Headers({ cookie: cookiesDe(outra.cabecalhos) }) },
        ),
      ).toEqual(RECUSADO);
    }
    expect(await sessoesDe(p.id)).toHaveLength(0);
  });

  it("desativar a pessoa derruba a sessão do Google na hora e impede a próxima entrada", async () => {
    const p = await novaPessoa("COM");
    const volta = await peloGoogle(p);
    if (volta.tipo !== "entrou") throw new Error(volta.tipo);
    await desativarAcesso(p.id, { motivo: "saiu" }, { quem: await umAdm() });
    expect(await conferirSessaoDaEquipe(new Headers({ cookie: cookiesDe(volta.cabecalhos) }))).toMatchObject({ motivo: "sem_sessao" });
    expect(await peloGoogle(p)).toEqual(RECUSADO);
  });

  it.each(["COM", "ADM"] as const)("%s com as duas etapas redefinidas só volta ao Google depois de reativar com a senha", async (perfil) => {
    const p = await novaPessoa(perfil);
    const enviar = async () => ({ idMensagem: "" });
    await redefinirDuasEtapas(p.id, { motivo: "perdeu o celular" }, { quem: await umAdm(), urlSite: "http://localhost:3000", enviar });
    expect(await peloGoogle(p)).toEqual(RECUSADO);
    expect(await sessoesDe(p.id)).toHaveLength(0);

    const login = await entrar({ email: p.email, senha: SENHA });
    if (login.tipo !== "ativar_duas_etapas") throw new Error(login.tipo);
    const cabecalhos = new Headers({ cookie: cookiesDe(login.cabecalhos) });
    const etapa = await etapaDaReativacao(cabecalhos);
    if (etapa.tipo !== "qr") throw new Error(etapa.tipo);
    expect((await confirmarReativacao({ codigo: await codigoTotp(etapa.chave) }, { cabecalhos, enviar })).tipo).toBe("ok");
    expect((await peloGoogle(p)).tipo).toBe(perfil === "ADM" ? "precisa_codigo" : "entrou");
  });
});
