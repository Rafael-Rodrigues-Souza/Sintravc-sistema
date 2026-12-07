import { and, asc, eq, like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { bahiaParaUtc } from "@/lib/datas";
import { banco } from "@/lib/db";
import { conteudo, notificacaoEquipe, pessoaEquipe } from "@/lib/db/schema";
import { naBahia } from "@/testes/datas";
import { pessoaDaEquipe } from "@/testes/equipe";
import { conteudoGravado, criadosDaVisaoGeral, documentoNoAr, imagemGravada, parceiroNoSite } from "@/testes/visao-geral";

import { avisarTarefasDoDia, semanaIso } from "./avisar";

const DIA = 24 * 60 * 60 * 1000;

const criados = criadosDaVisaoGeral();
afterAll(async () => {
  // O T07 avisa todas as pessoas ativas do banco de teste: apaga os avisos dele.
  await banco().delete(notificacaoEquipe).where(like(notificacaoEquipe.tipo, "visao_geral.%"));
  await criados.apagar();
});

const avisosDe = (pessoaId: string, tipo: string) =>
  banco()
    .select()
    .from(notificacaoEquipe)
    .where(and(eq(notificacaoEquipe.pessoaId, pessoaId), eq(notificacaoEquipe.tipo, tipo)))
    .orderBy(asc(notificacaoEquipe.id));

async function pessoaNaSituacao(perfil: "ADM" | "COM", situacao: "pendente" | "desativada") {
  const quem = await pessoaDaEquipe(perfil);
  await banco().update(pessoaEquipe).set({ situacao }).where(eq(pessoaEquipe.id, quem.id));
  return quem;
}

describe("T07 · avisos da Visão geral no sino (E74)", () => {
  it("vigência e parceiro: dois dias seguidos com a mesma situação não repetem o aviso; vão para ADM e ADM Comunicação, não para a COM", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const admCom = await pessoaDaEquipe("ADM_COM");
    const com = await pessoaDaEquipe("COM");
    const edital = await documentoNoAr(criados, adm, "edital", { fim: "2034-07-03" });
    const p = await parceiroNoSite(criados, adm, bahiaParaUtc("2034-07-20", "00:00")!);

    await avisarTarefasDoDia({ agora: naBahia("2034-07-01", "07:00") });
    await avisarTarefasDoDia({ agora: naBahia("2034-07-02", "07:00") });

    const vigencia = (await avisosDe(adm.id, "visao_geral.vigencia")).filter((a) => a.link?.endsWith(edital.id));
    expect(vigencia).toHaveLength(1);
    expect(vigencia[0]).toMatchObject({
      texto: `${edital.titulo} encerra a vigência em 2 dias (até 03/07). Atualize o documento ou arquive-o.`,
      chave: `vigencia:${edital.id}:2034-07-03:${adm.id}`,
      lidaEm: null,
    });
    expect((await avisosDe(adm.id, "visao_geral.parceiro_vencendo")).filter((a) => a.link?.endsWith(p.id))).toHaveLength(1);
    expect((await avisosDe(admCom.id, "visao_geral.vigencia")).filter((a) => a.link?.endsWith(edital.id))).toHaveLength(1);
    expect(await avisosDe(com.id, "visao_geral.vigencia")).toHaveLength(0);
    expect(await avisosDe(com.id, "visao_geral.parceiro_vencendo")).toHaveLength(0);
  });

  it("rascunho parado vai só ao autor; mexer nele e deixá-lo parar de novo gera um aviso novo", async () => {
    const autor = await pessoaDaEquipe("COM");
    const outra = await pessoaDaEquipe("COM");
    const dia1 = naBahia("2035-03-10", "07:00");
    const r = await conteudoGravado(criados, autor, { tipo: "noticia", atualizadoEm: new Date(dia1.getTime() - 10 * DIA) });

    await avisarTarefasDoDia({ agora: dia1 });
    await avisarTarefasDoDia({ agora: new Date(dia1.getTime() + DIA) });
    expect((await avisosDe(autor.id, "visao_geral.rascunho_parado")).filter((a) => a.link?.endsWith(r.id))).toHaveLength(1);
    expect((await avisosDe(outra.id, "visao_geral.rascunho_parado")).filter((a) => a.link?.endsWith(r.id))).toHaveLength(0);

    // Alguém mexe no rascunho no dia 1, e ele para de novo: no dia 9 já passou de 7 dias.
    await banco().update(conteudo).set({ atualizadoEm: new Date(dia1.getTime() + 60 * 60 * 1000) }).where(eq(conteudo.id, r.id));
    await avisarTarefasDoDia({ agora: new Date(dia1.getTime() + 9 * DIA) });

    const avisos = (await avisosDe(autor.id, "visao_geral.rascunho_parado")).filter((a) => a.link?.endsWith(r.id));
    expect(avisos).toHaveLength(2);
    expect(avisos[1]!.texto).toBe(`O rascunho “${r.titulo}” está parado há mais de 7 dias. Termine, agende ou exclua.`);
  });

  it("imagens sem texto alternativo: um resumo por semana ISO (na Bahia) para ADM, ADM Comunicação e COM", async () => {
    const com = await pessoaDaEquipe("COM");
    const atd = await pessoaDaEquipe("ATD");
    await imagemGravada(criados, com, null);

    await avisarTarefasDoDia({ agora: naBahia("2036-06-02", "07:00") }); // segunda
    await avisarTarefasDoDia({ agora: naBahia("2036-06-07", "07:00") }); // sábado, mesma semana
    expect(await avisosDe(com.id, "visao_geral.imagens_sem_alt")).toHaveLength(1);

    await avisarTarefasDoDia({ agora: naBahia("2036-06-09", "07:00") }); // segunda seguinte
    const avisos = await avisosDe(com.id, "visao_geral.imagens_sem_alt");
    expect(avisos.map((a) => a.chave)).toEqual([`midia.sem_alt:2036-W23:${com.id}`, `midia.sem_alt:2036-W24:${com.id}`]);
    expect(avisos[0]!.link).toBe("/painel/midia?filtro=sem_alt");
    expect(await avisosDe(atd.id, "visao_geral.imagens_sem_alt")).toHaveLength(0);
  });

  it("pessoa pendente ou desativada não recebe nada, em nenhum tipo", async () => {
    const desativada = await pessoaNaSituacao("ADM", "desativada");
    const pendente = await pessoaNaSituacao("ADM", "pendente");
    const autorDesativado = await pessoaNaSituacao("COM", "desativada");
    const adm = await pessoaDaEquipe("ADM");
    await documentoNoAr(criados, adm, "acordo", { fim: "2037-01-11" });
    await parceiroNoSite(criados, adm, bahiaParaUtc("2037-01-20", "00:00")!);
    await imagemGravada(criados, adm, null);
    await conteudoGravado(criados, autorDesativado, { tipo: "noticia", atualizadoEm: naBahia("2036-12-01") });

    await avisarTarefasDoDia({ agora: naBahia("2037-01-10", "07:00") });

    for (const quem of [desativada, pendente, autorDesativado]) {
      expect(await banco().select().from(notificacaoEquipe).where(eq(notificacaoEquipe.pessoaId, quem.id))).toEqual([]);
    }
    expect((await avisosDe(adm.id, "visao_geral.vigencia")).length).toBeGreaterThan(0);
  });
});

describe("semanaIso", () => {
  it.each([
    ["2036-06-02", "2036-W23"],
    ["2036-06-08", "2036-W23"],
    ["2036-06-09", "2036-W24"],
    ["2027-01-01", "2026-W53"],
    ["2026-12-28", "2026-W53"],
    ["2025-12-29", "2026-W01"],
  ])("%s é %s", (dia, semana) => {
    expect(semanaIso(dia)).toBe(semana);
  });
});
