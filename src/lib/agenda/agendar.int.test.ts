import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { agendamento, atividade, pessoaAtendida, servico, servicoHorario, servicoResponsavel } from "@/lib/db/schema";
import { nomeParaBusca } from "@/lib/pessoas-atendidas/regras";
import { SemPermissao, type QuemDaEquipe } from "@/lib/permissoes";
import { naBahia } from "@/testes/datas";
import { pessoaDaEquipe } from "@/testes/equipe";

import { agendar, ErroAgenda, type EntradaAgendar } from "./agendar";
import { horariosLivres } from "./leitura";

// Segunda-feira, 04/03/2030, com faixa das 8h às 12h e horários de 30 min. "Agora" é sexta, 01/03, às 9h.
const SEG = "2030-03-04";
const AGORA = naBahia("2030-03-01", "09:00");
const agora = () => AGORA;

const criados = { servicos: [] as string[], pessoas: [] as string[] };

afterAll(async () => {
  // Agendamentos primeiro (as FKs são restrict). A Atividade é só inserção e fica.
  if (criados.servicos.length) await banco().delete(agendamento).where(inArray(agendamento.servicoId, criados.servicos));
  if (criados.pessoas.length) {
    // Dependentes antes dos titulares (o titular_id é restrict).
    await banco().delete(pessoaAtendida).where(inArray(pessoaAtendida.titularId, criados.pessoas));
    await banco().delete(pessoaAtendida).where(inArray(pessoaAtendida.id, criados.pessoas));
  }
  if (criados.servicos.length) await banco().delete(servico).where(inArray(servico.id, criados.servicos));
});

/** As linhas da Atividade de um alvo, na ordem em que foram gravadas (id é uuidv7). */
const atividadesDe = (id: string) => banco().select().from(atividade).where(eq(atividade.alvoId, id)).orderBy(atividade.id);

async function novoServico({
  capacidade = 1,
  limiteMensal = null,
  indisponivel = false,
  responsaveis = [],
}: { capacidade?: number; limiteMensal?: number | null; indisponivel?: boolean; responsaveis?: string[] } = {}) {
  const adm = await pessoaDaEquipe("ADM");
  const nome = `Salão ${crypto.randomUUID().slice(0, 6)}`;
  const [s] = await banco()
    .insert(servico)
    .values({ nome, icone: "Scissors", duracaoMin: 30, capacidade, limiteMensal, indisponivel, criadoPor: adm.id, atualizadoPor: adm.id })
    .returning({ id: servico.id });
  criados.servicos.push(s!.id);
  await banco().insert(servicoHorario).values({ servicoId: s!.id, diaSemana: 1, inicio: "08:00", fim: "12:00" });
  if (responsaveis.length) await banco().insert(servicoResponsavel).values(responsaveis.map((pessoaId) => ({ servicoId: s!.id, pessoaId })));
  return { id: s!.id, nome };
}

async function novaPessoa(quem?: QuemDaEquipe) {
  const autor = quem ?? (await pessoaDaEquipe("ATD"));
  const nome = `Gilson ${crypto.randomUUID().slice(0, 6)}`;
  const [p] = await banco()
    .insert(pessoaAtendida)
    .values({ nome, nomeBusca: nomeParaBusca(nome), celular: "77988881234", empresa: "Viação", criadoPor: autor.id, atualizadoPor: autor.id })
    .returning({ id: pessoaAtendida.id });
  criados.pessoas.push(p!.id);
  return { id: p!.id, nome };
}

/** Um agendamento já existente, gravado direto. O cancelado leva o tipo e o motivo, como pede o banco (E68). */
async function existente(servicoId: string, pessoaId: string, inicio: Date, estado: (typeof agendamento.$inferInsert)["estado"]) {
  const cancelamento = estado === "cancelado" ? { canceladoPorTipo: "equipe" as const, canceladoEm: inicio, motivoCancelamento: "Teste" } : {};
  await banco()
    .insert(agendamento)
    .values({ servicoId, pessoaAtendidaId: pessoaId, inicio, fim: new Date(inicio.getTime() + 30 * 60_000), estado, origem: "balcao", ...cancelamento });
}

const pedido = (servicoId: string, pessoaAtendidaId: string, hora = "08:00", mais: Partial<EntradaAgendar> = {}): EntradaAgendar => ({
  servicoId,
  pessoaAtendidaId,
  inicio: naBahia(SEG, hora).toISOString(),
  origem: "balcao",
  ...mais,
});

/** Espera até alguma conexão ficar parada num lock (até 5 s), para a corrida acontecer de verdade. */
async function esperarAlguemTravado() {
  for (let i = 0; i < 100; i++) {
    const [linha] = await banco().execute<{ n: number }>(
      sql`select count(*)::int as n from pg_stat_activity where wait_event_type = 'Lock' and datname = current_database()`,
    );
    if ((linha?.n ?? 0) > 0) return;
    await new Promise((ok) => setTimeout(ok, 50));
  }
}

const contar = async (servicoId: string) => (await banco().select({ id: agendamento.id }).from(agendamento).where(eq(agendamento.servicoId, servicoId))).length;

describe("agendar pela equipe (E67, RF59)", () => {
  it("CA da #82: o ADM Atendimento marca num serviço de outra pessoa para alguém cadastrado na hora; a Atividade tem tudo", async () => {
    const ana = await pessoaDaEquipe("ATD", "Ana Lima");
    const s = await novoServico({ responsaveis: [ana.id] });
    const recepcao = await pessoaDaEquipe("ADM_ATD", "Recepção");
    const p = await novaPessoa(recepcao);

    const { id } = await agendar(pedido(s.id, p.id, "09:30", { origem: "telefone" }), { quem: recepcao, agora });

    const [linha] = await banco().select().from(agendamento).where(eq(agendamento.id, id));
    expect(linha).toMatchObject({
      servicoId: s.id,
      pessoaAtendidaId: p.id,
      estado: "confirmado",
      origem: "telefone",
      criadoPor: recepcao.id,
      excecaoLimite: false,
      motivoExcecao: null,
    });
    expect(linha!.inicio.toISOString()).toBe("2030-03-04T12:30:00.000Z");
    expect(linha!.fim.toISOString()).toBe("2030-03-04T13:00:00.000Z");

    const registros = await atividadesDe(id);
    expect(registros).toHaveLength(1);
    expect(registros[0]).toMatchObject({ acao: "agendamento.criar", area: "agenda", atorTipo: "pessoa", atorId: recepcao.id, alvoTipo: "agendamento", motivo: null });
    expect(registros[0]!.detalhe).toEqual({
      origem: "telefone",
      pessoa_atendida_id: p.id,
      pessoa_atendida: p.nome,
      servico_id: s.id,
      servico: s.nome,
      inicio: "2030-03-04T12:30:00.000Z",
      fim: "2030-03-04T13:00:00.000Z",
      excecao_limite: false,
    });
  });

  it("COM e ADM Comunicação não marcam", async () => {
    const s = await novoServico();
    const p = await novaPessoa();
    for (const perfil of ["COM", "ADM_COM"] as const) {
      await expect(agendar(pedido(s.id, p.id), { quem: await pessoaDaEquipe(perfil), agora })).rejects.toBeInstanceOf(SemPermissao);
    }
  });
});

describe("Atendimento só marca nos seus serviços (RN56, spec §4)", () => {
  it("marca no seu; no de outro o servidor nega e nada é gravado", async () => {
    const ana = await pessoaDaEquipe("ATD");
    const outro = await pessoaDaEquipe("ATD");
    const seu = await novoServico({ responsaveis: [ana.id] });
    const deOutro = await novoServico({ responsaveis: [outro.id] });
    const p = await novaPessoa();

    await agendar(pedido(seu.id, p.id), { quem: ana, agora });
    await expect(agendar(pedido(deOutro.id, p.id), { quem: ana, agora })).rejects.toBeInstanceOf(SemPermissao);
    expect(await contar(deOutro.id)).toBe(0);
  });

  it("deixou de ser responsável enquanto marcava: o servidor confere de novo na transação e nega", async () => {
    const ana = await pessoaDaEquipe("ATD");
    const s = await novoServico({ responsaveis: [ana.id] });
    const p = await novaPessoa();

    // Outra tela salva o serviço tirando a Ana (como salvarServico, com o serviço travado para edição).
    let marcacao: Promise<unknown> | undefined;
    await banco().transaction(async (tx) => {
      await tx.select().from(servico).where(eq(servico.id, s.id)).for("update");
      marcacao = agendar(pedido(s.id, p.id), { quem: ana, agora }).catch((erro: unknown) => erro);
      await esperarAlguemTravado();
      await tx.delete(servicoResponsavel).where(eq(servicoResponsavel.servicoId, s.id));
    });

    expect(await marcacao).toBeInstanceOf(SemPermissao);
    expect(await contar(s.id)).toBe(0);
  });
});

describe("horário (RN24, RN36, E67)", () => {
  it("fora da grade, passado ou além da antecedência é recusado", async () => {
    const s = await novoServico();
    const p = await novaPessoa();
    const adm = await pessoaDaEquipe("ADM");
    for (const inicio of [naBahia(SEG, "08:10"), naBahia(SEG, "12:00"), naBahia("2030-02-25", "08:00"), naBahia("2030-04-08", "08:00")]) {
      await expect(agendar({ ...pedido(s.id, p.id), inicio: inicio.toISOString() }, { quem: adm, agora }), inicio.toISOString()).rejects.toMatchObject({
        codigo: "horario_invalido",
      });
    }
    expect(await contar(s.id)).toBe(0);
  });

  it("serviço indisponível não recebe agendamento", async () => {
    const s = await novoServico({ indisponivel: true });
    const p = await novaPessoa();
    await expect(agendar(pedido(s.id, p.id), { quem: await pessoaDaEquipe("ADM"), agora })).rejects.toMatchObject({ codigo: "indisponivel" });
  });

  it("capacidade conta todo estado não cancelado naquele horário", async () => {
    const s = await novoServico({ capacidade: 3 });
    const adm = await pessoaDaEquipe("ADM");
    const inicio = naBahia(SEG, "08:00");
    await existente(s.id, (await novaPessoa()).id, inicio, "concluido");
    await existente(s.id, (await novaPessoa()).id, inicio, "faltou");
    await existente(s.id, (await novaPessoa()).id, inicio, "cancelado");

    await agendar(pedido(s.id, (await novaPessoa()).id), { quem: adm, agora });
    await expect(agendar(pedido(s.id, (await novaPessoa()).id), { quem: adm, agora })).rejects.toMatchObject({ codigo: "lotado" });
  });

  it("dois ao mesmo tempo no último lugar: só um passa (RNF05)", async () => {
    const s = await novoServico({ capacidade: 1 });
    const adm = await pessoaDaEquipe("ADM");
    const [a, b] = [await novaPessoa(), await novaPessoa()];

    const resultados = await Promise.allSettled([agendar(pedido(s.id, a.id), { quem: adm, agora }), agendar(pedido(s.id, b.id), { quem: adm, agora })]);

    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const recusado = resultados.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(recusado.reason).toMatchObject({ codigo: "lotado" });
    expect(await contar(s.id)).toBe(1);
  });
});

describe("1 agendamento ativo por serviço, por pessoa (RN25)", () => {
  it("ativo é só confirmado no futuro: concluído, faltou e pendente de registro não impedem", async () => {
    const s = await novoServico({ capacidade: 5 });
    const p = await novaPessoa();
    const ontem = naBahia("2030-02-28", "08:00");
    await existente(s.id, p.id, ontem, "concluido");
    await existente(s.id, p.id, naBahia("2030-02-27", "08:00"), "faltou");
    await existente(s.id, p.id, naBahia("2030-02-26", "08:00"), "pendente_registro");

    await expect(agendar(pedido(s.id, p.id), { quem: await pessoaDaEquipe("ADM"), agora })).resolves.toMatchObject({ id: expect.any(String) });
  });

  it("com um confirmado amanhã no serviço, não ganha outro (nem com exceção)", async () => {
    const s = await novoServico({ capacidade: 5 });
    const p = await novaPessoa();
    await existente(s.id, p.id, naBahia("2030-03-02", "08:00"), "confirmado");
    const adm = await pessoaDaEquipe("ADM");

    await expect(agendar(pedido(s.id, p.id), { quem: adm, agora })).rejects.toMatchObject({ codigo: "ja_tem_ativo" });
    await expect(agendar(pedido(s.id, p.id, "08:00", { excecao: { motivo: "Pedido da diretoria" } }), { quem: adm, agora })).rejects.toMatchObject({
      codigo: "ja_tem_ativo",
    });
  });

  it("um confirmado que já passou não conta como ativo", async () => {
    const s = await novoServico({ capacidade: 5 });
    const p = await novaPessoa();
    await existente(s.id, p.id, naBahia("2030-02-28", "08:00"), "confirmado");
    await expect(agendar(pedido(s.id, p.id), { quem: await pessoaDaEquipe("ADM"), agora })).resolves.toBeTruthy();
  });

  it("dois ao mesmo tempo para a mesma pessoa no mesmo serviço, em horários diferentes: só um passa (RNF05)", async () => {
    const s = await novoServico({ capacidade: 5 });
    const p = await novaPessoa();
    const adm = await pessoaDaEquipe("ADM");

    const resultados = await Promise.allSettled([
      agendar(pedido(s.id, p.id, "08:00"), { quem: adm, agora }),
      agendar(pedido(s.id, p.id, "10:00"), { quem: adm, agora }),
    ]);

    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((resultados.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ codigo: "ja_tem_ativo" });
    expect(await contar(s.id)).toBe(1);
  });

  it("vale por serviço: o mesmo dia em outro serviço passa", async () => {
    const [s1, s2] = [await novoServico(), await novoServico()];
    const p = await novaPessoa();
    const adm = await pessoaDaEquipe("ADM");
    await agendar(pedido(s1.id, p.id), { quem: adm, agora });
    await expect(agendar(pedido(s2.id, p.id), { quem: adm, agora })).resolves.toBeTruthy();
  });
});

describe("limite mensal com exceção (RN26, RN33)", () => {
  it("um pendente de registro no mês ocupa o limite; pede exceção com motivo", async () => {
    const s = await novoServico({ capacidade: 5, limiteMensal: 1 });
    const p = await novaPessoa();
    await existente(s.id, p.id, naBahia("2030-03-01", "08:00"), "pendente_registro");

    const erro = await agendar(pedido(s.id, p.id), { quem: await pessoaDaEquipe("ADM"), agora }).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroAgenda);
    expect(erro).toMatchObject({ codigo: "limite", precisaExcecao: true });
    expect(await contar(s.id)).toBe(1);
  });

  it("confirmado, concluído e faltou também contam; cancelado e outro mês não", async () => {
    const s = await novoServico({ capacidade: 5, limiteMensal: 2 });
    const adm = await pessoaDaEquipe("ADM");

    const livre = await novaPessoa();
    await existente(s.id, livre.id, naBahia("2030-03-01", "08:00"), "cancelado");
    await existente(s.id, livre.id, naBahia("2030-02-28", "08:00"), "concluido");
    await existente(s.id, livre.id, naBahia("2030-02-27", "08:00"), "faltou");
    await existente(s.id, livre.id, naBahia("2030-03-01", "08:30"), "concluido");
    await expect(agendar(pedido(s.id, livre.id), { quem: adm, agora })).resolves.toBeTruthy();

    const cheia = await novaPessoa();
    await existente(s.id, cheia.id, naBahia("2030-03-01", "08:00"), "faltou");
    await existente(s.id, cheia.id, naBahia("2030-03-01", "08:30"), "concluido");
    await expect(agendar(pedido(s.id, cheia.id, "09:00"), { quem: adm, agora })).rejects.toMatchObject({ codigo: "limite" });
  });

  it("com a exceção e o motivo, passa; a Atividade leva a exceção e o motivo", async () => {
    const ana = await pessoaDaEquipe("ATD");
    const s = await novoServico({ capacidade: 5, limiteMensal: 1, responsaveis: [ana.id] });
    const p = await novaPessoa();
    await existente(s.id, p.id, naBahia("2030-03-01", "08:00"), "concluido");

    const { id } = await agendar(pedido(s.id, p.id, "08:00", { excecao: { motivo: "  Retorno pedido pelo médico  " } }), { quem: ana, agora });

    const [linha] = await banco().select().from(agendamento).where(eq(agendamento.id, id));
    expect(linha).toMatchObject({ excecaoLimite: true, motivoExcecao: "Retorno pedido pelo médico", criadoPor: ana.id });
    const [registro] = await atividadesDe(id);
    expect(registro).toMatchObject({ acao: "agendamento.criar", atorId: ana.id, motivo: "Retorno pedido pelo médico" });
    expect(registro!.detalhe).toMatchObject({ excecao_limite: true, origem: "balcao", pessoa_atendida_id: p.id, servico_id: s.id, inicio: "2030-03-04T11:00:00.000Z" });
  });

  it("para um dependente, a Atividade leva dependente_de com o titular", async () => {
    const s = await novoServico();
    const titular = await novaPessoa();
    const adm = await pessoaDaEquipe("ADM");
    const [dep] = await banco()
      .insert(pessoaAtendida)
      .values({ nome: "Lucas dependente", nomeBusca: "lucas dependente", titularId: titular.id, parentesco: "Filho", criadoPor: adm.id, atualizadoPor: adm.id })
      .returning({ id: pessoaAtendida.id });
    criados.pessoas.push(dep!.id);

    const { id } = await agendar(pedido(s.id, dep!.id), { quem: adm, agora });

    const [registro] = await atividadesDe(id);
    expect(registro!.detalhe).toMatchObject({ pessoa_atendida_id: dep!.id, dependente_de: titular.id });
    expect(registro!.detalhe).not.toHaveProperty("titular_id");
  });

  it("exceção sem motivo é recusada com o campo", async () => {
    const s = await novoServico({ capacidade: 5, limiteMensal: 1 });
    const p = await novaPessoa();
    await existente(s.id, p.id, naBahia("2030-03-01", "08:00"), "concluido");
    await expect(agendar(pedido(s.id, p.id, "08:00", { excecao: { motivo: "   " } }), { quem: await pessoaDaEquipe("ADM_ATD"), agora })).rejects.toMatchObject({
      codigo: "motivo",
    });
  });

  it("sem atingir o limite, a exceção é ignorada (não vira exceção à toa)", async () => {
    const s = await novoServico({ capacidade: 5, limiteMensal: 2 });
    const p = await novaPessoa();
    const { id } = await agendar(pedido(s.id, p.id, "08:00", { excecao: { motivo: "Sem necessidade" } }), { quem: await pessoaDaEquipe("ADM"), agora });
    const [linha] = await banco()
      .select()
      .from(agendamento)
      .where(and(eq(agendamento.id, id)));
    expect(linha).toMatchObject({ excecaoLimite: false, motivoExcecao: null });
  });

  it("recusado não grava agendamento nem Atividade", async () => {
    const s = await novoServico({ capacidade: 5, limiteMensal: 1 });
    const p = await novaPessoa();
    await existente(s.id, p.id, naBahia("2030-03-01", "08:00"), "concluido");
    const antes = (await banco().select({ id: atividade.id }).from(atividade).where(eq(atividade.acao, "agendamento.criar"))).length;
    await agendar(pedido(s.id, p.id), { quem: await pessoaDaEquipe("ADM"), agora }).catch(() => undefined);
    const depois = (await banco().select({ id: atividade.id }).from(atividade).where(eq(atividade.acao, "agendamento.criar"))).length;
    expect(depois).toBe(antes);
    expect(await contar(s.id)).toBe(1);
  });
});

describe("a tela e o servidor contam igual (contagens.ts)", () => {
  it("horário lotado some dos livres e agendar recusa; o que aparece livre, agendar aceita", async () => {
    const s = await novoServico({ capacidade: 1 });
    const adm = await pessoaDaEquipe("ADM");
    await existente(s.id, (await novaPessoa()).id, naBahia(SEG, "08:00"), "pendente_registro");

    const { horarios } = await horariosLivres({ servicoId: s.id, dia: SEG }, { quem: adm, agora });
    expect(horarios.map((h) => h.inicio)).not.toContain(naBahia(SEG, "08:00").toISOString());
    await expect(agendar(pedido(s.id, (await novaPessoa()).id, "08:00"), { quem: adm, agora })).rejects.toMatchObject({ codigo: "lotado" });
    await agendar({ ...pedido(s.id, (await novaPessoa()).id), inicio: horarios[0]!.inicio }, { quem: adm, agora });
  });

  it("o aviso de uso bate com a recusa: 1 ativo (RN25) e limite do mês (RN26)", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const comAtivo = await novaPessoa();
    const s = await novoServico({ capacidade: 5, limiteMensal: 1 });
    await existente(s.id, comAtivo.id, naBahia(SEG, "11:00"), "confirmado");
    const ativo = await horariosLivres({ servicoId: s.id, dia: SEG, pessoaAtendidaId: comAtivo.id }, { quem: adm, agora });
    expect(ativo.uso).toMatchObject({ ativoEm: naBahia(SEG, "11:00").toISOString(), limiteAtingido: true });
    await expect(agendar(pedido(s.id, comAtivo.id), { quem: adm, agora })).rejects.toMatchObject({ codigo: "ja_tem_ativo" });

    const noLimite = await novaPessoa();
    await existente(s.id, noLimite.id, naBahia("2030-03-01", "08:00"), "concluido");
    const limite = await horariosLivres({ servicoId: s.id, dia: SEG, pessoaAtendidaId: noLimite.id }, { quem: adm, agora });
    expect(limite.uso).toEqual({ ativoEm: null, usadosNoMes: 1, limiteMensal: 1, limiteAtingido: true, suspensaAte: null });
    await expect(agendar(pedido(s.id, noLimite.id), { quem: adm, agora })).rejects.toMatchObject({ codigo: "limite" });

    const livre = await novaPessoa();
    const semUso = await horariosLivres({ servicoId: s.id, dia: SEG, pessoaAtendidaId: livre.id }, { quem: adm, agora });
    expect(semUso.uso).toEqual({ ativoEm: null, usadosNoMes: 0, limiteMensal: 1, limiteAtingido: false, suspensaAte: null });
    await agendar(pedido(s.id, livre.id), { quem: adm, agora });
  });
});
