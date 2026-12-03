import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { remarcacao, suspensao } from "@/lib/db/schema";
import { SemPermissao } from "@/lib/permissoes";
import { apagarCriados, atividadesDe, existente, lerAgendamento, membro, novaPessoa, novosCriados, novoServico } from "@/testes/agenda";
import { naBahia } from "@/testes/datas";

import { cancelarAgendamento } from "./cancelar";
import { horariosLivres } from "./leitura";
import { remarcarAgendamento } from "./remarcar";

// Serviço de segunda a sexta, das 8h às 12h, em horários de 30 min. "Agora" é segunda, 04/03/2030, às 7h.
const criados = novosCriados();
afterAll(() => apagarCriados(criados));
const agora = () => naBahia("2030-03-04", "07:00");

async function cenario({ capacidade = 1, limiteMensal = null as number | null } = {}) {
  const atd = await membro(criados, "ATD");
  const s = await novoServico(criados, { responsaveis: [atd.id], capacidade, limiteMensal, dias: [1, 2, 3, 4, 5] });
  const pessoa = await novaPessoa(criados);
  const id = await existente(s.id, pessoa.id, naBahia("2030-03-05", "09:00"));
  return { atd, s, pessoa, id, deps: { quem: atd, agora } };
}

describe("cancelar pela equipe (RN28, E68)", () => {
  it("sem motivo, não cancela", async () => {
    const { id, deps } = await cenario();
    await expect(cancelarAgendamento({ id, motivo: "  ", mensagem: "" }, deps)).rejects.toMatchObject({ codigo: "motivo" });
    expect((await lerAgendamento(id)).estado).toBe("confirmado");
  });

  it("com motivo, cancela, guarda a mensagem, grava a Atividade e devolve o celular para avisar", async () => {
    const { id, atd, deps } = await cenario();
    const r = await cancelarAgendamento({ id, motivo: "Profissional doente", mensagem: "Olá, seu horário foi cancelado." }, deps);
    expect(r.contato).toEqual({ celular: "77988881234", doTitular: false });
    expect(await lerAgendamento(id)).toMatchObject({
      estado: "cancelado",
      canceladoPorTipo: "equipe",
      canceladoPor: atd.id,
      canceladoEm: agora(),
      motivoCancelamento: "Profissional doente",
      mensagemPessoa: "Olá, seu horário foi cancelado.",
    });
    const [registro] = await atividadesDe(id);
    expect(registro).toMatchObject({ acao: "agendamento.cancelar", atorId: atd.id, motivo: "Profissional doente" });
  });

  it("o horário cancelado volta a ficar livre", async () => {
    const { s, id, deps } = await cenario();
    await cancelarAgendamento({ id, motivo: "Pedido da pessoa", mensagem: "" }, deps);
    const { horarios } = await horariosLivres({ servicoId: s.id, dia: "2030-03-05" }, deps);
    expect(horarios.map((h) => h.inicio)).toContain(naBahia("2030-03-05", "09:00").toISOString());
  });

  it("só cancela confirmado: pendente e concluído se resolvem pela presença", async () => {
    const { s, pessoa, deps } = await cenario();
    const pendente = await existente(s.id, pessoa.id, naBahia("2030-03-01", "09:00"), "pendente_registro");
    const concluido = await existente(s.id, pessoa.id, naBahia("2030-03-01", "09:30"), "concluido");
    await expect(cancelarAgendamento({ id: pendente, motivo: "x", mensagem: "" }, deps)).rejects.toMatchObject({ codigo: "estado" });
    await expect(cancelarAgendamento({ id: concluido, motivo: "x", mensagem: "" }, deps)).rejects.toMatchObject({ codigo: "estado" });
  });

  it("ATD de outro serviço não cancela; ADM Atendimento cancela em qualquer um", async () => {
    const { id } = await cenario();
    const outroAtd = await membro(criados, "ATD");
    await expect(cancelarAgendamento({ id, motivo: "x", mensagem: "" }, { quem: outroAtd, agora })).rejects.toBeInstanceOf(SemPermissao);
    await cancelarAgendamento({ id, motivo: "Feriado municipal", mensagem: "" }, { quem: await membro(criados, "ADM_ATD"), agora });
  });

  it("dependente sem celular: o contato é o do titular", async () => {
    const { atd, s, pessoa } = await cenario();
    const filho = await novaPessoa(criados, { celular: null, titularId: pessoa.id });
    const id = await existente(s.id, filho.id, naBahia("2030-03-06", "09:00"));
    const r = await cancelarAgendamento({ id, motivo: "Pedido do titular", mensagem: "" }, { quem: atd, agora });
    expect(r.contato).toEqual({ celular: "77988881234", doTitular: true });
  });
});

describe("remarcar pela equipe (RN26, RN28, E68)", () => {
  it("sem motivo, não remarca", async () => {
    const { id, deps } = await cenario();
    const inicio = naBahia("2030-03-06", "10:00").toISOString();
    await expect(remarcarAgendamento({ id, inicio, motivo: "", mensagem: "" }, deps)).rejects.toMatchObject({ codigo: "motivo" });
    expect((await lerAgendamento(id)).inicio).toEqual(naBahia("2030-03-05", "09:00"));
  });

  it("muda o horário da mesma linha, grava a remarcação e a Atividade com de/para", async () => {
    const { id, atd, deps } = await cenario();
    const novo = naBahia("2030-03-06", "10:00");
    await remarcarAgendamento({ id, inicio: novo.toISOString(), motivo: "Pessoa pediu outro dia", mensagem: "Seu horário mudou." }, deps);
    const linha = await lerAgendamento(id);
    expect(linha).toMatchObject({ inicio: novo, fim: new Date(novo.getTime() + 30 * 60_000), estado: "confirmado", mensagemPessoa: "Seu horário mudou." });
    const [r] = await banco().select().from(remarcacao).where(eq(remarcacao.agendamentoId, id));
    expect(r).toMatchObject({ inicioAnterior: naBahia("2030-03-05", "09:00"), inicioNovo: novo, porTipo: "equipe", porId: atd.id, motivo: "Pessoa pediu outro dia" });
    const [registro] = await atividadesDe(id);
    expect(registro).toMatchObject({ acao: "agendamento.remarcar", motivo: "Pessoa pediu outro dia" });
    expect(registro!.detalhe).toMatchObject({ de: naBahia("2030-03-05", "09:00").toISOString(), para: novo.toISOString() });
  });

  it("não é uso novo: não confere o limite, nem o do mês novo (RN26, E68)", async () => {
    const { s, pessoa, id, deps } = await cenario({ limiteMensal: 1 });
    // Em abril, a pessoa já usou o limite.
    await existente(s.id, pessoa.id, naBahia("2030-04-01", "08:00"), "concluido");
    await remarcarAgendamento({ id, inicio: naBahia("2030-03-07", "08:00").toISOString(), motivo: "Troca de dia", mensagem: "" }, deps);
    await remarcarAgendamento({ id, inicio: naBahia("2030-04-02", "08:00").toISOString(), motivo: "Troca de mês", mensagem: "" }, deps);
    expect((await lerAgendamento(id)).inicio).toEqual(naBahia("2030-04-02", "08:00"));
  });

  it("não confere a suspensão (não é uso novo)", async () => {
    const { s, pessoa, id, deps } = await cenario();
    const falta = await existente(s.id, pessoa.id, naBahia("2030-03-01", "08:00"), "faltou");
    await banco()
      .insert(suspensao)
      .values({ pessoaAtendidaId: pessoa.id, inicio: naBahia("2030-03-01", "09:00"), fim: naBahia("2030-03-16", "09:00"), faltaAgendamentoId: falta });
    await remarcarAgendamento({ id, inicio: naBahia("2030-03-08", "08:00").toISOString(), motivo: "Troca", mensagem: "" }, deps);
  });

  it("respeita a capacidade e a grade: lotado, fora da grade, já passou ou o mesmo horário são recusados", async () => {
    const { s, id, deps } = await cenario();
    await existente(s.id, (await novaPessoa(criados)).id, naBahia("2030-03-06", "08:00"));
    const tentar = (inicio: Date) => remarcarAgendamento({ id, inicio: inicio.toISOString(), motivo: "Troca", mensagem: "" }, deps);
    await expect(tentar(naBahia("2030-03-06", "08:00"))).rejects.toMatchObject({ codigo: "lotado" });
    await expect(tentar(naBahia("2030-03-06", "13:00"))).rejects.toMatchObject({ codigo: "horario_invalido" });
    await expect(tentar(naBahia("2030-03-09", "08:00"))).rejects.toMatchObject({ codigo: "horario_invalido" }); // sábado
    await expect(tentar(naBahia("2030-03-01", "08:00"))).rejects.toMatchObject({ codigo: "horario_invalido" });
    await expect(tentar(naBahia("2030-03-05", "09:00"))).rejects.toMatchObject({ codigo: "horario_invalido" });
  });

  it("só remarca confirmado", async () => {
    const { s, pessoa, deps } = await cenario();
    const cancelado = await existente(s.id, pessoa.id, naBahia("2030-03-05", "10:00"), "cancelado");
    await expect(remarcarAgendamento({ id: cancelado, inicio: naBahia("2030-03-06", "10:00").toISOString(), motivo: "x", mensagem: "" }, deps)).rejects.toMatchObject({
      codigo: "estado",
    });
  });

  it("ATD de outro serviço não remarca", async () => {
    const { id } = await cenario();
    const outroAtd = await membro(criados, "ATD");
    await expect(remarcarAgendamento({ id, inicio: naBahia("2030-03-06", "10:00").toISOString(), motivo: "x", mensagem: "" }, { quem: outroAtd, agora })).rejects.toBeInstanceOf(
      SemPermissao,
    );
  });
});
