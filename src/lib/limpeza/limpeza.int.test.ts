import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { criarPessoaDeTeste } from "@/lib/acesso/pessoas-de-teste";
import { banco } from "@/lib/db";
import { atividade, convite, notificacaoEquipe, parametro, registroAcesso, sessao, tokenSenha, verificacao } from "@/lib/db/schema";
import { limparCacheParametros } from "@/lib/parametros";

import { limparDadosVencidos } from ".";

const DIA = 24 * 60 * 60_000;
const agora = new Date("2026-12-08T07:00:00Z");
const antes = (dias: number) => new Date(agora.getTime() - dias * DIA);
const depois = (dias: number) => new Date(agora.getTime() + dias * DIA);

let pessoaId: string;

beforeAll(async () => {
  const p = await criarPessoaDeTeste({ nome: "Limpeza", email: `limpeza-${Date.now()}@sintravc.local`, perfil: "ADM", senha: "senha-certa-123" });
  pessoaId = p.id;
  // O banco é um só na rodada: começa sem o que outros testes deixaram vencido.
  await limparDadosVencidos(agora);
});

afterEach(async () => {
  await banco().update(parametro).set({ valor: 90 }).where(eq(parametro.chave, "guarda.notificacoes_dias"));
  limparCacheParametros();
});

async function notificacao(criadoEm: Date) {
  const [n] = await banco()
    .insert(notificacaoEquipe)
    .values({ pessoaId, tipo: "noticia.agendamento_falhou", texto: "teste", criadoEm })
    .returning({ id: notificacaoEquipe.id });
  return n!.id;
}

async function registro(quando: Date) {
  const [r] = await banco().insert(registroAcesso).values({ pessoaId, ip: "203.0.113.7", quando }).returning({ id: registroAcesso.id });
  return r!.id;
}

const existem = async (tabela: typeof notificacaoEquipe | typeof registroAcesso, ids: string[]) =>
  (await banco().select({ id: tabela.id }).from(tabela).where(inArray(tabela.id, ids))).map((l) => l.id).sort();

describe("limpeza diária (T10, E25, E76)", () => {
  it("apaga notificações com mais de 90 dias (guarda.notificacoes_dias) e mantém as mais novas", async () => {
    const velha = await notificacao(antes(91));
    const nova = await notificacao(antes(89));
    const r = await limparDadosVencidos(agora);
    expect(r.notificacoes).toBe(1);
    expect(await existem(notificacaoEquipe, [velha, nova])).toEqual([nova]);
  });

  it("o corte segue o Parametro: com 30 dias, a de 45 dias também sai", async () => {
    const n = await notificacao(antes(45));
    await banco().update(parametro).set({ valor: 30 }).where(eq(parametro.chave, "guarda.notificacoes_dias"));
    limparCacheParametros();
    await limparDadosVencidos(agora);
    expect(await existem(notificacaoEquipe, [n])).toEqual([]);
  });

  it("apaga registros de acesso com mais de 6 meses de calendário (guarda.logs_acesso_meses)", async () => {
    const seteMeses = await registro(new Date("2026-05-07T07:00:00Z"));
    const quaseSeis = await registro(new Date("2026-06-09T07:00:00Z"));
    const r = await limparDadosVencidos(agora);
    expect(r.registrosDeAcesso).toBe(1);
    expect(await existem(registroAcesso, [seteMeses, quaseSeis])).toEqual([quaseSeis]);
  });

  it("apaga tokens, convites, verificações e sessões vencidos e mantém os válidos", async () => {
    const hash = () => randomUUID();
    await banco().insert(tokenSenha).values([
      { sujeito: "equipe", sujeitoId: pessoaId, tokenHash: "vencido-" + hash(), expiraEm: antes(1) },
      { sujeito: "equipe", sujeitoId: pessoaId, tokenHash: "valido-" + hash(), expiraEm: depois(1) },
    ]);
    await banco().insert(convite).values([
      { pessoaId, tokenHash: "vencido-" + hash(), expiraEm: antes(1) },
      { pessoaId, tokenHash: "valido-" + hash(), expiraEm: depois(1) },
    ]);
    await banco().insert(verificacao).values([
      { identificador: "vencido", valor: hash(), expiraEm: antes(1) },
      { identificador: "valido", valor: hash(), expiraEm: depois(1) },
    ]);
    await banco().insert(sessao).values([
      { pessoaId, token: "vencido-" + hash(), expiraEm: antes(1) },
      { pessoaId, token: "valido-" + hash(), expiraEm: depois(1) },
    ]);

    const r = await limparDadosVencidos(agora);

    expect(r).toMatchObject({ tokensDeSenha: 1, convites: 1, verificacoes: 1, sessoes: 1 });
    const sobrou = (linhas: { chave: string }[]) => linhas.map((l) => l.chave.split("-")[0]);
    expect(sobrou(await banco().select({ chave: tokenSenha.tokenHash }).from(tokenSenha).where(eq(tokenSenha.sujeitoId, pessoaId)))).toEqual(["valido"]);
    expect(sobrou(await banco().select({ chave: convite.tokenHash }).from(convite).where(eq(convite.pessoaId, pessoaId)))).toEqual(["valido"]);
    expect(sobrou(await banco().select({ chave: sessao.token }).from(sessao).where(eq(sessao.pessoaId, pessoaId)))).toEqual(["valido"]);
    expect(
      await banco().select({ i: verificacao.identificador }).from(verificacao).where(inArray(verificacao.identificador, ["vencido", "valido"])),
    ).toEqual([{ i: "valido" }]);
  });

  it("registra na Atividade, como sistema e só com as contagens; sem nada vencido, não registra", async () => {
    const limpezas = () =>
      banco()
        .select({ atorTipo: atividade.atorTipo, area: atividade.area, detalhe: atividade.detalhe })
        .from(atividade)
        .where(eq(atividade.acao, "sistema.limpeza"))
        .orderBy(atividade.id);
    const antesDeTudo = (await limpezas()).length;

    await notificacao(antes(100));
    await limparDadosVencidos(agora);
    const linhas = await limpezas();
    expect(linhas).toHaveLength(antesDeTudo + 1);
    expect(linhas.at(-1)).toEqual({
      atorTipo: "sistema",
      area: "acesso",
      detalhe: { notificacoes: 1, registros_de_acesso: 0, links_de_nova_senha: 0, convites: 0, verificacoes: 0, sessoes: 0 },
    });

    await limparDadosVencidos(agora);
    expect(await limpezas()).toHaveLength(antesDeTudo + 1);
  });
});
