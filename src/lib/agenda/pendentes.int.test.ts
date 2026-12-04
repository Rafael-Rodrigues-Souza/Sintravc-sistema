import { asc, eq, like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { notificacaoEquipe, pessoaEquipe } from "@/lib/db/schema";
import { apagarCriados, atividadesDe, existente, lerAgendamento, membro, novaPessoa, novosCriados, novoServico } from "@/testes/agenda";
import { naBahia } from "@/testes/datas";

import { contarPendentes, listarPendentes, marcarPendentes } from "./pendentes";

const criados = novosCriados();
afterAll(async () => {
  await apagarCriados(criados);
  // A tarefa avisa todos os ADMs ativos do banco de teste: apaga os avisos dela.
  await banco().delete(notificacaoEquipe).where(like(notificacaoEquipe.tipo, "agenda.%"));
});

const notificacoesDe = (pessoaId: string) =>
  banco().select().from(notificacaoEquipe).where(eq(notificacaoEquipe.pessoaId, pessoaId)).orderBy(asc(notificacaoEquipe.id));

describe("Pendente de registro às 23h59 (T12, RN30, E16, E68)", () => {
  it("todo confirmado que já terminou vira pendente, inclusive de um dia em que a tarefa não rodou", async () => {
    const s = await novoServico(criados);
    const pessoa = await novaPessoa(criados);
    const ontem = await existente(s.id, pessoa.id, naBahia("2030-03-04", "08:00"));
    const hoje = await existente(s.id, pessoa.id, naBahia("2030-03-11", "11:30"));
    const amanha = await existente(s.id, pessoa.id, naBahia("2030-03-18", "08:00"));
    const concluido = await existente(s.id, pessoa.id, naBahia("2030-03-11", "08:00"), "concluido");

    const r = await marcarPendentes({ agora: naBahia("2030-03-11", "23:59") });
    expect(r.marcados).toBeGreaterThanOrEqual(2);
    expect((await lerAgendamento(ontem)).estado).toBe("pendente_registro");
    expect((await lerAgendamento(hoje)).estado).toBe("pendente_registro");
    expect((await lerAgendamento(amanha)).estado).toBe("confirmado");
    expect((await lerAgendamento(concluido)).estado).toBe("concluido");
    const [registro] = await atividadesDe(hoje);
    expect(registro).toMatchObject({ acao: "agendamento.pendente", atorTipo: "sistema", atorId: null });
  });

  it("avisa cada responsável ativo e manda um resumo a cada ADM geral e ADM Atendimento ativo, sem duplicar", async () => {
    const ana = await membro(criados, "ATD");
    const bia = await membro(criados, "ATD");
    const semServico = await membro(criados, "ATD");
    const adm = await membro(criados, "ADM");
    const admAtd = await membro(criados, "ADM_ATD");
    const admCom = await membro(criados, "ADM_COM");
    const admDesativado = await membro(criados, "ADM");
    await banco().update(pessoaEquipe).set({ situacao: "desativada" }).where(eq(pessoaEquipe.id, admDesativado.id));

    const s = await novoServico(criados, { responsaveis: [ana.id, bia.id], capacidade: 3 });
    const pessoa = await novaPessoa(criados);
    await existente(s.id, pessoa.id, naBahia("2030-03-25", "08:00"));
    await existente(s.id, (await novaPessoa(criados)).id, naBahia("2030-03-25", "08:00"));

    const agora = naBahia("2030-03-25", "23:59");
    await marcarPendentes({ agora });
    await marcarPendentes({ agora });

    const [daAna] = await notificacoesDe(ana.id);
    expect(await notificacoesDe(ana.id)).toHaveLength(1);
    expect(daAna).toMatchObject({ tipo: "agenda.presenca_pendente", chave: `agenda.pendente:2030-03-25:${ana.id}` });
    expect(daAna!.texto).toContain(`2 atendimentos com presença pendente: ${s.nome} (2)`);
    expect(await notificacoesDe(bia.id)).toHaveLength(1);
    expect(await notificacoesDe(semServico.id)).toHaveLength(0);
    expect(await notificacoesDe(adm.id)).toEqual([expect.objectContaining({ tipo: "agenda.presenca_pendente_resumo", chave: `agenda.pendente:2030-03-25:resumo:${adm.id}` })]);
    expect(await notificacoesDe(admAtd.id)).toHaveLength(1);
    expect(await notificacoesDe(admCom.id)).toHaveLength(0);
    expect(await notificacoesDe(admDesativado.id)).toHaveLength(0);
  });

  it("um aviso só por responsável, juntando os serviços dele no texto (E68)", async () => {
    const ana = await membro(criados, "ATD");
    const s1 = await novoServico(criados, { responsaveis: [ana.id] });
    const s2 = await novoServico(criados, { responsaveis: [ana.id] });
    await existente(s1.id, (await novaPessoa(criados)).id, naBahia("2030-04-08", "08:00"));
    await existente(s2.id, (await novaPessoa(criados)).id, naBahia("2030-04-08", "09:00"));
    await marcarPendentes({ agora: naBahia("2030-04-08", "23:59") });
    const avisos = await notificacoesDe(ana.id);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]!.chave).toBe(`agenda.pendente:2030-04-08:${ana.id}`);
    expect(avisos[0]!.texto).toContain(s1.nome);
    expect(avisos[0]!.texto).toContain(s2.nome);
  });

  it("o resumo dos ADMs sai todo dia com pendência em aberto, mesmo sem nenhuma nova, com o total e os serviços", async () => {
    const adm = await membro(criados, "ADM");
    const s = await novoServico(criados);
    await existente(s.id, (await novaPessoa(criados)).id, naBahia("2030-01-02", "08:00"), "pendente_registro");
    const r = await marcarPendentes({ agora: naBahia("2030-01-20", "23:59") });
    expect(r.marcados).toBe(0);
    const [resumo] = await notificacoesDe(adm.id);
    expect(resumo).toMatchObject({ tipo: "agenda.presenca_pendente_resumo", chave: `agenda.pendente:2030-01-20:resumo:${adm.id}` });
    expect(resumo!.texto).toMatch(/\d+ atendimentos? com presença pendente/);
    expect(resumo!.texto).toContain(s.nome);
  });

  it("a faixa da agenda conta pela mesma regra: o ATD só os seus serviços, os ADMs todos", async () => {
    const ana = await membro(criados, "ATD");
    const s = await novoServico(criados, { responsaveis: [ana.id] });
    const outro = await novoServico(criados);
    const pessoa = await novaPessoa(criados);
    const meu = await existente(s.id, pessoa.id, naBahia("2030-04-01", "08:00"), "pendente_registro");
    const deOutro = await existente(outro.id, pessoa.id, naBahia("2030-04-01", "08:00"), "pendente_registro");

    expect(await contarPendentes({ quem: ana })).toBe(1);
    expect((await listarPendentes({ quem: ana })).map((p) => p.id)).toEqual([meu]);
    const admAtd = await membro(criados, "ADM_ATD");
    const ids = (await listarPendentes({ quem: admAtd })).map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([meu, deOutro]));
    expect(await contarPendentes({ quem: await membro(criados, "COM") })).toBe(0);
  });
});

