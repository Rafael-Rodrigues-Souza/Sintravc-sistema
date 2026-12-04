import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { bloqueio, bloqueioServico } from "@/lib/db/schema";
import { SemPermissao } from "@/lib/permissoes";
import { apagarCriados, atividadesDe, esperarAlguemTravado, existente, lerAgendamento, membro, novaPessoa, novosCriados, novoServico } from "@/testes/agenda";
import { naBahia } from "@/testes/datas";

import { agendar } from "./agendar";
import { bloquearHorario, listarBloqueios, previaDoBloqueio, removerBloqueio, type PedidoBloqueio } from "./bloqueios";
import { agendaDosDias, horariosLivres } from "./leitura";
import { remarcarAgendamento } from "./remarcar";

// Serviços de segunda a sexta, das 8h às 12h, em horários de 30 min. "Agora" é segunda, 04/03/2030, às 7h.
const criados = novosCriados();
afterAll(() => apagarCriados(criados));
const agora = () => naBahia("2030-03-04", "07:00");

async function cenario() {
  const atd = await membro(criados, "ATD");
  const s = await novoServico(criados, { responsaveis: [atd.id], capacidade: 2, dias: [1, 2, 3, 4, 5] });
  const outro = await novoServico(criados, { dias: [1, 2, 3, 4, 5] });
  const pessoa = await novaPessoa(criados);
  return { atd, s, outro, pessoa, deps: { quem: atd, agora } };
}

const pedidoDe = (servicoIds: string[], mais: Partial<PedidoBloqueio> = {}): PedidoBloqueio => ({
  servicoIds,
  de: "2030-03-06",
  ate: "2030-03-06",
  diaInteiro: true,
  motivo: "Feriado municipal",
  ...mais,
});

describe("prévia e bloqueio (RN35, E68)", () => {
  it("cancela exatamente os da prévia: confirmados do período, da faixa e dos serviços escolhidos", async () => {
    const { s, outro, pessoa, deps } = await cenario();
    const p2 = await novaPessoa(criados);
    const dentro = await existente(s.id, pessoa.id, naBahia("2030-03-06", "09:00"));
    const dentro2 = await existente(s.id, p2.id, naBahia("2030-03-06", "09:30"));
    const foraDaFaixa = await existente(s.id, pessoa.id, naBahia("2030-03-06", "11:00"));
    const outroDia = await existente(s.id, pessoa.id, naBahia("2030-03-07", "09:00"));
    const outroServico = await existente(outro.id, pessoa.id, naBahia("2030-03-06", "09:00"));
    const concluido = await existente(s.id, p2.id, naBahia("2030-03-06", "08:00"), "concluido");
    const pedido = pedidoDe([s.id], { diaInteiro: false, faixaInicio: "08:00", faixaFim: "10:00" });

    const { afetados } = await previaDoBloqueio(pedido, deps);
    expect(afetados.map((x) => x.id)).toEqual([dentro, dentro2]);

    const r = await bloquearHorario(pedido, deps);
    expect(r.cancelados.map((x) => x.id)).toEqual(afetados.map((x) => x.id));
    expect(r.cancelados[0]).toMatchObject({ pessoa: pessoa.nome, servico: s.nome, contato: { celular: "77988881234", doTitular: false } });
    expect(r.cancelados[0]!.mensagem).toContain("foi cancelado. Motivo: Feriado municipal.");
    expect(await lerAgendamento(dentro)).toMatchObject({ estado: "cancelado", canceladoPorTipo: "bloqueio", motivoCancelamento: "Feriado municipal", bloqueioId: r.id });
    for (const id of [foraDaFaixa, outroDia, outroServico]) expect((await lerAgendamento(id)).estado).toBe("confirmado");
    expect((await lerAgendamento(concluido)).estado).toBe("concluido");

    expect((await atividadesDe(r.id)).map((l) => l.acao)).toEqual(["bloqueio.criar"]);
    const [cancelamento] = await atividadesDe(dentro);
    expect(cancelamento).toMatchObject({ acao: "agendamento.cancelar", motivo: "Feriado municipal" });
    expect(cancelamento!.detalhe).toMatchObject({ cancelado_por_tipo: "bloqueio", bloqueio_id: r.id });
  });

  it("não cancela atendimento que já começou: ele segue a presença", async () => {
    const { s, pessoa } = await cenario();
    const comecou = await existente(s.id, pessoa.id, naBahia("2030-03-06", "09:00"));
    const depois = await existente(s.id, pessoa.id, naBahia("2030-03-06", "10:00"));
    const deps = { quem: await membro(criados, "ADM"), agora: () => naBahia("2030-03-06", "09:10") };
    const { afetados } = await previaDoBloqueio(pedidoDe([s.id]), deps);
    expect(afetados.map((x) => x.id)).toEqual([depois]);
    await bloquearHorario(pedidoDe([s.id]), deps);
    expect((await lerAgendamento(comecou)).estado).toBe("confirmado");
    expect((await lerAgendamento(depois)).estado).toBe("cancelado");
  });

  it("o horário bloqueado some dos livres, aparece na grade com o motivo e agendar e remarcar recusam", async () => {
    const { s, pessoa, deps } = await cenario();
    const id = await existente(s.id, pessoa.id, naBahia("2030-03-07", "09:00"));
    await bloquearHorario(pedidoDe([s.id], { diaInteiro: false, faixaInicio: "08:00", faixaFim: "09:00" }), deps);

    const { horarios } = await horariosLivres({ servicoId: s.id, dia: "2030-03-06" }, deps);
    expect(horarios.map((h) => h.inicio)).not.toContain(naBahia("2030-03-06", "08:00").toISOString());
    expect(horarios.map((h) => h.inicio)).toContain(naBahia("2030-03-06", "09:00").toISOString());

    const { dias } = await agendaDosDias({ dias: ["2030-03-06"], filtro: { tipo: "servico", servicoId: s.id } }, deps);
    expect(dias[0]!.itens.filter((i) => i.tipo === "bloqueado")).toEqual([
      { tipo: "bloqueado", servicoId: s.id, inicio: naBahia("2030-03-06", "08:00").toISOString(), fim: naBahia("2030-03-06", "09:00").toISOString(), motivo: "Feriado municipal" },
    ]);
    expect(dias[0]!.itens.some((i) => i.tipo === "livre" && i.inicio === naBahia("2030-03-06", "08:30").toISOString())).toBe(false);

    const inicio = naBahia("2030-03-06", "08:30").toISOString();
    await expect(agendar({ servicoId: s.id, pessoaAtendidaId: (await novaPessoa(criados)).id, inicio, origem: "balcao" }, deps)).rejects.toMatchObject({ codigo: "bloqueado" });
    await expect(remarcarAgendamento({ id, inicio, motivo: "Troca", mensagem: "" }, deps)).rejects.toMatchObject({ codigo: "bloqueado" });
  });

  it("valida o pedido: serviços, período, faixa e motivo", async () => {
    const { s, deps } = await cenario();
    await expect(previaDoBloqueio(pedidoDe([]), deps)).rejects.toMatchObject({ codigo: "dados" });
    await expect(previaDoBloqueio(pedidoDe([s.id], { de: "2030-03-07", ate: "2030-03-06" }), deps)).rejects.toMatchObject({ codigo: "dados" });
    await expect(previaDoBloqueio(pedidoDe([s.id], { de: "2030-03-01", ate: "2030-03-01" }), deps)).rejects.toMatchObject({ codigo: "dados" });
    await expect(previaDoBloqueio(pedidoDe([s.id], { diaInteiro: false, faixaInicio: "10:00", faixaFim: "09:00" }), deps)).rejects.toMatchObject({ codigo: "dados" });
    await expect(bloquearHorario(pedidoDe([s.id], { motivo: " " }), deps)).rejects.toMatchObject({ codigo: "motivo" });
  });

  it("ATD só bloqueia os seus serviços; ADM Atendimento bloqueia qualquer um", async () => {
    const { s, outro, deps } = await cenario();
    await expect(previaDoBloqueio(pedidoDe([s.id, outro.id]), deps)).rejects.toBeInstanceOf(SemPermissao);
    await expect(bloquearHorario(pedidoDe([s.id, outro.id]), deps)).rejects.toBeInstanceOf(SemPermissao);
    await expect(bloquearHorario(pedidoDe([s.id]), { quem: await membro(criados, "COM"), agora })).rejects.toBeInstanceOf(SemPermissao);
    await bloquearHorario(pedidoDe([s.id]), deps);
    await bloquearHorario(pedidoDe([s.id, outro.id]), { quem: await membro(criados, "ADM_ATD"), agora });
  });

  it("um agendar que chega durante o bloqueio espera e é recusado", async () => {
    const { s, pessoa, deps } = await cenario();
    const adm = await membro(criados, "ADM");
    let marcacao: Promise<unknown> | undefined;
    await banco().transaction(async (tx) => {
      // Como bloquearHorario: o serviço travado (exclusivo) e o bloqueio gravado antes do commit.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`agenda-bloqueio:${s.id}`}, 0))`);
      const [b] = await tx.insert(bloqueio).values({ de: "2030-03-06", ate: "2030-03-06", diaInteiro: true, motivo: "Reforma", criadoPor: adm.id }).returning({ id: bloqueio.id });
      await tx.insert(bloqueioServico).values({ bloqueioId: b!.id, servicoId: s.id });
      marcacao = agendar({ servicoId: s.id, pessoaAtendidaId: pessoa.id, inicio: naBahia("2030-03-06", "09:00").toISOString(), origem: "balcao" }, deps).catch((e: unknown) => e);
      await esperarAlguemTravado();
    });
    expect(await marcacao).toMatchObject({ codigo: "bloqueado" });
  });
});

describe("remover e listar bloqueios (E68)", () => {
  it("remove o que não terminou: o horário volta a ficar livre, mas os cancelados não voltam", async () => {
    const { s, pessoa, deps } = await cenario();
    const id = await existente(s.id, pessoa.id, naBahia("2030-03-06", "09:00"));
    const r = await bloquearHorario(pedidoDe([s.id]), deps);
    expect((await listarBloqueios(deps)).find((b) => b.id === r.id)).toMatchObject({ motivo: "Feriado municipal", servicos: [s.nome], cancelados: 1, podeRemover: true });

    await removerBloqueio({ id: r.id }, deps);
    expect((await listarBloqueios(deps)).some((b) => b.id === r.id)).toBe(false);
    const { horarios } = await horariosLivres({ servicoId: s.id, dia: "2030-03-06" }, deps);
    expect(horarios.map((h) => h.inicio)).toContain(naBahia("2030-03-06", "08:00").toISOString());
    expect((await lerAgendamento(id)).estado).toBe("cancelado");
    expect((await atividadesDe(r.id)).map((l) => l.acao)).toEqual(["bloqueio.criar", "bloqueio.remover"]);
  });

  it("confere pelo fim real: uma faixa que já acabou hoje não se remove; a que ainda não acabou, sim", async () => {
    const { s, deps } = await cenario();
    const faixa = await bloquearHorario(pedidoDe([s.id], { diaInteiro: false, faixaInicio: "08:00", faixaFim: "10:00" }), deps);
    await expect(removerBloqueio({ id: faixa.id }, { ...deps, agora: () => naBahia("2030-03-06", "10:30") })).rejects.toMatchObject({ codigo: "estado" });
    await removerBloqueio({ id: faixa.id }, { ...deps, agora: () => naBahia("2030-03-06", "09:30") });
    const inteiro = await bloquearHorario(pedidoDe([s.id]), deps);
    await removerBloqueio({ id: inteiro.id }, { ...deps, agora: () => naBahia("2030-03-06", "23:00") });
  });

  it("não remove bloqueio já terminado nem de serviço de outro ATD", async () => {
    const { s, outro, deps } = await cenario();
    const r = await bloquearHorario(pedidoDe([s.id]), deps);
    await expect(removerBloqueio({ id: r.id }, { ...deps, agora: () => naBahia("2030-03-07", "08:00") })).rejects.toMatchObject({ codigo: "estado" });

    const adm = await membro(criados, "ADM");
    const deOutro = await bloquearHorario(pedidoDe([outro.id]), { quem: adm, agora });
    expect((await listarBloqueios(deps)).find((b) => b.id === deOutro.id)?.podeRemover).toBe(false);
    await expect(removerBloqueio({ id: deOutro.id }, deps)).rejects.toBeInstanceOf(SemPermissao);
    const [linha] = await banco().select().from(bloqueio).where(eq(bloqueio.id, deOutro.id));
    expect(linha!.removidoEm).toBeNull();
  });
});
