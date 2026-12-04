import { asc, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { suspensao } from "@/lib/db/schema";
import { SemPermissao } from "@/lib/permissoes";
import { apagarCriados, atividadesDe, existente, lerAgendamento, membro, novaPessoa, novosCriados, novoServico } from "@/testes/agenda";
import { naBahia } from "@/testes/datas";

import { agendar, ErroAgenda } from "./agendar";
import { suspensaoDaPessoa } from "./historico";
import { horariosLivres } from "./leitura";
import { corrigirPresenca, registrarPresenca } from "./presenca";

// Segundas de março de 2030: 04, 11, 18 e 25; abril começa numa segunda (01/04).
const criados = novosCriados();
afterAll(() => apagarCriados(criados));

const em = (dia: string, hora: string) => () => naBahia(dia, hora);
const DIA_15 = 15 * 24 * 60 * 60_000;

const suspensoesDe = (pessoaId: string) =>
  banco().select().from(suspensao).where(eq(suspensao.pessoaAtendidaId, pessoaId)).orderBy(asc(suspensao.id));

async function cenario() {
  const atd = await membro(criados, "ATD");
  const s = await novoServico(criados, { responsaveis: [atd.id] });
  const outro = await novoServico(criados);
  const pessoa = await novaPessoa(criados);
  return { atd, s, outro, pessoa };
}

describe("registrar presença (E18, E68)", () => {
  it("só a partir do horário do atendimento", async () => {
    const { atd, s, pessoa } = await cenario();
    const id = await existente(s.id, pessoa.id, naBahia("2030-03-04", "09:00"));
    await expect(registrarPresenca({ id, resultado: "concluido" }, { quem: atd, agora: em("2030-03-04", "08:59") })).rejects.toMatchObject({ codigo: "cedo" });
    expect((await lerAgendamento(id)).estado).toBe("confirmado");
  });

  it("Atendido grava o estado, quem e quando, e a Atividade na mesma transação", async () => {
    const { atd, s, pessoa } = await cenario();
    const id = await existente(s.id, pessoa.id, naBahia("2030-03-04", "09:00"));
    const agora = naBahia("2030-03-04", "09:10");
    await registrarPresenca({ id, resultado: "concluido" }, { quem: atd, agora: () => agora });
    const linha = await lerAgendamento(id);
    expect(linha).toMatchObject({ estado: "concluido", presencaPor: atd.id, presencaEm: agora });
    const [registro] = await atividadesDe(id);
    expect(registro).toMatchObject({ acao: "agendamento.presenca", area: "agenda", atorId: atd.id, motivo: null });
    expect(registro!.detalhe).toMatchObject({ de: "confirmado", para: "concluido" });
  });

  it("um Pendente de registro se registra sem motivo", async () => {
    const { atd, s, pessoa } = await cenario();
    const id = await existente(s.id, pessoa.id, naBahia("2030-03-04", "09:00"), "pendente_registro");
    await registrarPresenca({ id, resultado: "faltou" }, { quem: atd, agora: em("2030-03-05", "10:00") });
    expect((await lerAgendamento(id)).estado).toBe("faltou");
  });

  it("não registra em cancelado nem por cima de uma presença já registrada (isso é corrigir)", async () => {
    const { atd, s, pessoa } = await cenario();
    const cancelado = await existente(s.id, pessoa.id, naBahia("2030-03-04", "09:00"), "cancelado");
    const concluido = await existente(s.id, pessoa.id, naBahia("2030-03-04", "09:30"), "concluido");
    const deps = { quem: atd, agora: em("2030-03-04", "11:00") };
    await expect(registrarPresenca({ id: cancelado, resultado: "concluido" }, deps)).rejects.toMatchObject({ codigo: "estado" });
    await expect(registrarPresenca({ id: concluido, resultado: "faltou" }, deps)).rejects.toMatchObject({ codigo: "estado" });
  });

  it("ADM e ADM Atendimento em qualquer serviço; ATD só nos seus; COM nunca", async () => {
    const { atd, outro, pessoa } = await cenario();
    const agora = em("2030-03-04", "11:00");
    const ids = await Promise.all(["08:00", "08:30", "09:00", "09:30"].map((h) => existente(outro.id, pessoa.id, naBahia("2030-03-04", h))));
    await expect(registrarPresenca({ id: ids[0]!, resultado: "concluido" }, { quem: atd, agora })).rejects.toBeInstanceOf(SemPermissao);
    await expect(registrarPresenca({ id: ids[0]!, resultado: "concluido" }, { quem: await membro(criados, "COM"), agora })).rejects.toBeInstanceOf(SemPermissao);
    await expect(registrarPresenca({ id: ids[0]!, resultado: "concluido" }, { quem: await membro(criados, "ADM_COM"), agora })).rejects.toBeInstanceOf(SemPermissao);
    await registrarPresenca({ id: ids[1]!, resultado: "concluido" }, { quem: await membro(criados, "ADM_ATD"), agora });
    await registrarPresenca({ id: ids[2]!, resultado: "concluido" }, { quem: await membro(criados, "ADM"), agora });
    expect((await lerAgendamento(ids[0]!)).estado).toBe("confirmado");
    expect((await lerAgendamento(ids[1]!)).estado).toBe("concluido");
  });
});

describe("corrigir presença (E68)", () => {
  it("exige motivo e grava de/para com o motivo na Atividade", async () => {
    const { atd, s, pessoa } = await cenario();
    const id = await existente(s.id, pessoa.id, naBahia("2030-03-04", "09:00"), "concluido");
    const deps = { quem: atd, agora: em("2030-03-04", "11:00") };
    await expect(corrigirPresenca({ id, resultado: "faltou", motivo: "   " }, deps)).rejects.toMatchObject({ codigo: "motivo" });
    await corrigirPresenca({ id, resultado: "faltou", motivo: "Marquei na pessoa errada" }, deps);
    expect((await lerAgendamento(id)).estado).toBe("faltou");
    const [registro] = await atividadesDe(id);
    expect(registro).toMatchObject({ acao: "agendamento.corrigir_presenca", motivo: "Marquei na pessoa errada" });
    expect(registro!.detalhe).toMatchObject({ de: "concluido", para: "faltou" });
  });

  it("só corrige presença já registrada e para o outro resultado", async () => {
    const { atd, s, pessoa } = await cenario();
    const confirmado = await existente(s.id, pessoa.id, naBahia("2030-03-04", "09:00"));
    const concluido = await existente(s.id, pessoa.id, naBahia("2030-03-04", "09:30"), "concluido");
    const deps = { quem: atd, agora: em("2030-03-04", "11:00") };
    await expect(corrigirPresenca({ id: confirmado, resultado: "faltou", motivo: "x" }, deps)).rejects.toMatchObject({ codigo: "estado" });
    await expect(corrigirPresenca({ id: concluido, resultado: "concluido", motivo: "x" }, deps)).rejects.toMatchObject({ codigo: "estado" });
  });
});

describe("faltas e suspensão (RN31, E29, E68)", () => {
  it("a 2ª falta no mês, em qualquer serviço, suspende por 15 dias a partir da data do atendimento da falta", async () => {
    const atd = await membro(criados, "ADM_ATD");
    const { s, outro, pessoa } = await cenario();
    const a = await existente(s.id, pessoa.id, naBahia("2030-03-04", "08:00"));
    const b = await existente(outro.id, pessoa.id, naBahia("2030-03-11", "08:00"));
    await registrarPresenca({ id: a, resultado: "faltou" }, { quem: atd, agora: em("2030-03-04", "09:00") });
    expect(await suspensoesDe(pessoa.id)).toHaveLength(0);

    const agora = naBahia("2030-03-11", "09:00");
    const r = await registrarPresenca({ id: b, resultado: "faltou" }, { quem: atd, agora: () => agora });
    const [criada] = await suspensoesDe(pessoa.id);
    const doAtendimento = naBahia("2030-03-11", "08:00");
    expect(criada).toMatchObject({ inicio: doAtendimento, fim: new Date(doAtendimento.getTime() + DIA_15), faltaAgendamentoId: b, encerradaEm: null });
    expect(r.suspensaAte).toBe(criada!.fim.toISOString());
    expect((await atividadesDe(pessoa.id)).map((l) => l.acao)).toEqual(["suspensao.criar"]);
    const [presenca] = await atividadesDe(b);
    expect(presenca!.detalhe).toMatchObject({ suspensao_ate: criada!.fim.toISOString() });
  });

  it("faltas em meses diferentes (no calendário da Bahia) não suspendem", async () => {
    const atd = await membro(criados, "ADM");
    const { s, pessoa } = await cenario();
    const marco = await existente(s.id, pessoa.id, naBahia("2030-03-25", "08:00"));
    const abril = await existente(s.id, pessoa.id, naBahia("2030-04-01", "08:00"));
    await registrarPresenca({ id: marco, resultado: "faltou" }, { quem: atd, agora: em("2030-03-25", "09:00") });
    await registrarPresenca({ id: abril, resultado: "faltou" }, { quem: atd, agora: em("2030-04-01", "09:00") });
    expect(await suspensoesDe(pessoa.id)).toHaveLength(0);
  });

  it("falta com a pessoa já suspensa não cria outra suspensão nem estende a atual", async () => {
    const atd = await membro(criados, "ADM");
    const { s, pessoa } = await cenario();
    const ids = await Promise.all(["03-04", "03-11", "03-18"].map((d) => existente(s.id, pessoa.id, naBahia(`2030-${d}`, "08:00"))));
    await registrarPresenca({ id: ids[0]!, resultado: "faltou" }, { quem: atd, agora: em("2030-03-04", "09:00") });
    await registrarPresenca({ id: ids[1]!, resultado: "faltou" }, { quem: atd, agora: em("2030-03-11", "09:00") });
    const r = await registrarPresenca({ id: ids[2]!, resultado: "faltou" }, { quem: atd, agora: em("2030-03-18", "09:00") });
    const lista = await suspensoesDe(pessoa.id);
    expect(lista).toHaveLength(1);
    expect(lista[0]!.fim).toEqual(new Date(naBahia("2030-03-11", "08:00").getTime() + DIA_15));
    expect(r.suspensaAte).toBe(lista[0]!.fim.toISOString());
  });

  it("corrigir Faltou → Atendido encerra a suspensão quando as faltas do mês ficam abaixo do limite", async () => {
    const atd = await membro(criados, "ADM");
    const { s, pessoa } = await cenario();
    const a = await existente(s.id, pessoa.id, naBahia("2030-03-04", "08:00"));
    const b = await existente(s.id, pessoa.id, naBahia("2030-03-11", "08:00"));
    await registrarPresenca({ id: a, resultado: "faltou" }, { quem: atd, agora: em("2030-03-04", "09:00") });
    await registrarPresenca({ id: b, resultado: "faltou" }, { quem: atd, agora: em("2030-03-11", "09:00") });
    const agora = naBahia("2030-03-12", "10:00");
    await corrigirPresenca({ id: b, resultado: "concluido", motivo: "Ele veio, registrei errado" }, { quem: atd, agora: () => agora });
    const [encerrada] = await suspensoesDe(pessoa.id);
    expect(encerrada).toMatchObject({ encerradaEm: agora, encerradaPor: atd.id, motivoEncerramento: "Ele veio, registrei errado" });
    expect((await atividadesDe(pessoa.id)).map((l) => l.acao)).toEqual(["suspensao.criar", "suspensao.encerrar"]);
  });

  it("com 3 faltas no mês, corrigir uma mantém a suspensão", async () => {
    const atd = await membro(criados, "ADM");
    const { s, pessoa } = await cenario();
    const ids = await Promise.all(["03-04", "03-11", "03-18"].map((d) => existente(s.id, pessoa.id, naBahia(`2030-${d}`, "08:00"))));
    for (const [i, d] of ["03-04", "03-11", "03-18"].entries()) {
      await registrarPresenca({ id: ids[i]!, resultado: "faltou" }, { quem: atd, agora: em(`2030-${d}`, "09:00") });
    }
    await corrigirPresenca({ id: ids[2]!, resultado: "concluido", motivo: "Registro errado" }, { quem: atd, agora: em("2030-03-19", "10:00") });
    const [mantida] = await suspensoesDe(pessoa.id);
    expect(mantida!.encerradaEm).toBeNull();
  });

  it("corrigir uma falta de outro mês não encerra a suspensão deste mês", async () => {
    const atd = await membro(criados, "ADM");
    const { s, pessoa } = await cenario();
    const fev = await existente(s.id, pessoa.id, naBahia("2030-02-25", "08:00"), "faltou");
    const a = await existente(s.id, pessoa.id, naBahia("2030-03-04", "08:00"));
    const b = await existente(s.id, pessoa.id, naBahia("2030-03-11", "08:00"));
    await registrarPresenca({ id: a, resultado: "faltou" }, { quem: atd, agora: em("2030-03-04", "09:00") });
    await registrarPresenca({ id: b, resultado: "faltou" }, { quem: atd, agora: em("2030-03-11", "09:00") });
    await corrigirPresenca({ id: fev, resultado: "concluido", motivo: "Registro errado" }, { quem: atd, agora: em("2030-03-12", "10:00") });
    expect((await suspensoesDe(pessoa.id))[0]!.encerradaEm).toBeNull();
  });

  it("corrigir Atendido → Faltou que completa 2 faltas no mês suspende", async () => {
    const atd = await membro(criados, "ADM");
    const { s, pessoa } = await cenario();
    await existente(s.id, pessoa.id, naBahia("2030-03-04", "08:00"), "faltou");
    const b = await existente(s.id, pessoa.id, naBahia("2030-03-11", "08:00"), "concluido");
    await corrigirPresenca({ id: b, resultado: "faltou", motivo: "Não veio" }, { quem: atd, agora: em("2030-03-12", "10:00") });
    expect(await suspensoesDe(pessoa.id)).toHaveLength(1);
  });

  it("corrigir para Faltou uma falta de um mês antigo não suspende hoje (a suspensão já venceu e fica só no histórico)", async () => {
    const atd = await membro(criados, "ADM");
    const { s, pessoa } = await cenario();
    await existente(s.id, pessoa.id, naBahia("2030-01-07", "08:00"), "faltou");
    const b = await existente(s.id, pessoa.id, naBahia("2030-01-14", "08:00"), "concluido");
    const agora = naBahia("2030-03-12", "10:00");
    const r = await corrigirPresenca({ id: b, resultado: "faltou", motivo: "Não veio, registrei errado" }, { quem: atd, agora: () => agora });
    expect(r.suspensaAte).toBeNull();
    const lista = await suspensoesDe(pessoa.id);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ inicio: naBahia("2030-01-14", "08:00"), fim: new Date(naBahia("2030-01-14", "08:00").getTime() + DIA_15) });
    const { uso } = await horariosLivres({ servicoId: s.id, dia: "2030-03-13", pessoaAtendidaId: pessoa.id }, { quem: atd, agora: () => agora });
    expect(uso?.suspensaAte).toBeNull();
    // Corrigir de novo não grava outra suspensão vencida do mesmo mês.
    await corrigirPresenca({ id: b, resultado: "concluido", motivo: "Veio sim" }, { quem: atd, agora: () => agora });
    await corrigirPresenca({ id: b, resultado: "faltou", motivo: "Não veio" }, { quem: atd, agora: () => agora });
    expect(await suspensoesDe(pessoa.id)).toHaveLength(1);
  });

  it("registrar tarde a falta que completa o limite conta da data do atendimento, não do registro", async () => {
    const atd = await membro(criados, "ADM");
    const { s, pessoa } = await cenario();
    await existente(s.id, pessoa.id, naBahia("2030-03-04", "08:00"), "faltou");
    const pendente = await existente(s.id, pessoa.id, naBahia("2030-03-05", "08:00"), "pendente_registro");
    const r = await registrarPresenca({ id: pendente, resultado: "faltou" }, { quem: atd, agora: em("2030-03-25", "09:00") });
    // 05/03 + 15 dias = 20/03, antes de 25/03: não fica suspensa.
    expect(r.suspensaAte).toBeNull();
  });

  it("a suspensão é só da pessoa que faltou: o titular de um dependente suspenso continua marcando (E29)", async () => {
    const atd = await membro(criados, "ADM");
    const { s, pessoa: titular } = await cenario();
    const filho = await novaPessoa(criados, { celular: null, titularId: titular.id });
    const a = await existente(s.id, filho.id, naBahia("2030-03-04", "08:00"));
    const b = await existente(s.id, filho.id, naBahia("2030-03-11", "08:00"));
    await registrarPresenca({ id: a, resultado: "faltou" }, { quem: atd, agora: em("2030-03-04", "09:00") });
    await registrarPresenca({ id: b, resultado: "faltou" }, { quem: atd, agora: em("2030-03-11", "09:00") });
    expect(await suspensoesDe(filho.id)).toHaveLength(1);
    expect(await suspensoesDe(titular.id)).toHaveLength(0);
  });
});

describe("agendar com a pessoa suspensa (E68)", () => {
  async function suspensa() {
    const atd = await membro(criados, "ATD");
    const s = await novoServico(criados, { responsaveis: [atd.id], dias: [1, 2, 3, 4, 5] });
    const pessoa = await novaPessoa(criados);
    const a = await existente(s.id, pessoa.id, naBahia("2030-03-04", "08:00"), "faltou");
    // A suspensão gravada direto: de 11/03 9h a 26/03 9h.
    const inicio = naBahia("2030-03-11", "09:00");
    await banco().insert(suspensao).values({ pessoaAtendidaId: pessoa.id, inicio, fim: new Date(inicio.getTime() + DIA_15), faltaAgendamentoId: a });
    const pedido = { servicoId: s.id, pessoaAtendidaId: pessoa.id, inicio: naBahia("2030-03-15", "10:00").toISOString(), origem: "balcao" as const };
    return { atd, s, pessoa, pedido, agora: em("2030-03-12", "10:00") };
  }

  it("recusa sem a exceção e pede o motivo a quem pode concedê-la", async () => {
    const { pedido, agora } = await suspensa();
    const erro = await agendar(pedido, { quem: await membro(criados, "ADM_ATD"), agora }).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroAgenda);
    expect(erro).toMatchObject({ codigo: "suspensa" });
  });

  it("ADM Atendimento marca com o motivo, que vai para a Atividade", async () => {
    const { pedido, agora } = await suspensa();
    const quem = await membro(criados, "ADM_ATD");
    await expect(agendar({ ...pedido, excecaoSuspensao: { motivo: "  " } }, { quem, agora })).rejects.toMatchObject({ codigo: "motivo" });
    const { id } = await agendar({ ...pedido, excecaoSuspensao: { motivo: "Consulta de retorno marcada pelo médico" } }, { quem, agora });
    const [registro] = await atividadesDe(id);
    expect(registro!.detalhe).toMatchObject({ excecao_suspensao: true, motivo_excecao_suspensao: "Consulta de retorno marcada pelo médico" });
  });

  it("o ATD responsável não concede a exceção: o servidor recusa", async () => {
    const { atd, pedido, agora } = await suspensa();
    await expect(agendar({ ...pedido, excecaoSuspensao: { motivo: "Pedido da pessoa" } }, { quem: atd, agora })).rejects.toBeInstanceOf(SemPermissao);
  });

  it("depois do fim da suspensão, marca normalmente", async () => {
    const { atd, pedido } = await suspensa();
    await agendar({ ...pedido, inicio: naBahia("2030-03-27", "10:00").toISOString() }, { quem: atd, agora: em("2030-03-26", "09:01") });
  });

  it("a tela recebe a data do fim da suspensão junto com o uso da pessoa", async () => {
    const { atd, s, pessoa, agora } = await suspensa();
    const { uso } = await horariosLivres({ servicoId: s.id, dia: "2030-03-15", pessoaAtendidaId: pessoa.id }, { quem: atd, agora });
    expect(uso?.suspensaAte).toBe(new Date(naBahia("2030-03-11", "09:00").getTime() + DIA_15).toISOString());
  });

  it("“Para quem” lê a suspensão só pela pessoa, sem serviço nem dia (E29); a Comunicação não lê", async () => {
    const { atd, pessoa, agora } = await suspensa();
    expect(await suspensaoDaPessoa(pessoa.id, { quem: atd, agora })).toBe(new Date(naBahia("2030-03-11", "09:00").getTime() + DIA_15).toISOString());
    expect(await suspensaoDaPessoa(pessoa.id, { quem: atd, agora: em("2030-03-27", "09:00") })).toBeNull();
    await expect(suspensaoDaPessoa(pessoa.id, { quem: await membro(criados, "COM"), agora })).rejects.toBeInstanceOf(SemPermissao);
  });
});

