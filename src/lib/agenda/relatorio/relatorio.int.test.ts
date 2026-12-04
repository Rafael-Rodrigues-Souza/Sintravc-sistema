import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { agendamento, pessoaAtendida } from "@/lib/db/schema";
import { SemPermissao } from "@/lib/permissoes";
import { apagarCriados, existente, membro, novaPessoa, novosCriados, novoServico } from "@/testes/agenda";
import { naBahia } from "@/testes/datas";

import { remarcarAgendamento } from "../remarcar";
import { POR_PAGINA, relatorioDeAtendimento, ServicoNaoEncontrado } from "./dados";
import { lerPeriodo } from "./periodo";

// Março de 2030: as segundas são 04, 11, 18 e 25. O "hoje" dos testes é 10/04/2030.
const criados = novosCriados();
afterAll(() => apagarCriados(criados));

const HOJE = () => naBahia("2030-04-10", "12:00");
const MARCO = lerPeriodo({ periodo: "mes", ref: "2030-03" }, "2030-04-10");

async function concluido(servicoId: string, pessoaId: string, inicio: Date, por: string) {
  const id = await existente(servicoId, pessoaId, inicio, "concluido");
  await banco().update(agendamento).set({ presencaPor: por, presencaEm: inicio }).where(eq(agendamento.id, id));
  return id;
}

async function cenario() {
  const atd = await membro(criados, "ATD");
  const s = await novoServico(criados, { responsaveis: [atd.id], dias: [0, 1, 2, 3, 4, 5, 6] });
  const outro = await novoServico(criados, { dias: [0, 1, 2, 3, 4, 5, 6] });
  const [ana, beto] = [await novaPessoa(criados), await novaPessoa(criados)];
  return { atd, s, outro, ana, beto };
}

describe("relatório de atendimento: o que conta (RN38, E69)", () => {
  it("realizado é só Concluído: confirmado e Pendente de registro ficam fora; faltas e cancelados à parte", async () => {
    const { atd, s, ana, beto } = await cenario();
    await concluido(s.id, ana.id, naBahia("2030-03-04", "08:00"), atd.id);
    await concluido(s.id, ana.id, naBahia("2030-03-11", "08:00"), atd.id);
    await concluido(s.id, beto.id, naBahia("2030-03-11", "08:30"), atd.id);
    await existente(s.id, beto.id, naBahia("2030-03-18", "08:00"), "faltou");
    await existente(s.id, beto.id, naBahia("2030-03-18", "09:00"), "pendente_registro");
    await existente(s.id, beto.id, naBahia("2030-03-25", "09:00"), "confirmado");
    await existente(s.id, ana.id, naBahia("2030-03-25", "10:00"), "cancelado");
    const porBloqueio = await existente(s.id, ana.id, naBahia("2030-03-25", "10:30"), "cancelado");
    await banco().update(agendamento).set({ canceladoPorTipo: "bloqueio" }).where(eq(agendamento.id, porBloqueio));

    const r = await relatorioDeAtendimento({ periodo: MARCO, servico: s.id }, { quem: atd, agora: HOJE });

    expect(r.total).toEqual({ realizados: 3, faltas: 1, cancelados: 2, canceladosEquipe: 1, canceladosBloqueio: 1, pessoas: 2 });
    // A faixa usa a mesma contagem da Agenda (E68): só o Pendente de registro, nos serviços da pessoa.
    expect(r.pendentes).toBe(1);
    expect(r.porServico).toEqual([expect.objectContaining({ id: s.id, realizados: 3, faltas: 1, cancelados: 2, pessoas: 2 })]);
    expect(r.grafico.agrupamento).toBe("dia");
    expect(r.grafico.barras).toHaveLength(31);
    expect(r.grafico.barras.find((b) => b.chave === "2030-03-11")?.total).toBe(2);
    expect(r.lista.linhas.map((l) => l.estado)).toEqual(["concluido", "concluido", "concluido"]);
    expect(r.lista.linhas[0]).toMatchObject({ registradoPor: expect.any(String), pessoa: beto.nome });
  });

  it("um atendimento às 23h30 da Bahia conta no próprio dia, mesmo já sendo o dia seguinte em UTC", async () => {
    const { atd, s, ana } = await cenario();
    await concluido(s.id, ana.id, naBahia("2030-03-31", "23:30"), atd.id);
    const r = await relatorioDeAtendimento({ periodo: MARCO, servico: s.id }, { quem: atd, agora: HOJE });
    expect(r.total.realizados).toBe(1);
    expect(r.grafico.barras.at(-1)).toMatchObject({ chave: "2030-03-31", total: 1 });
    const abril = await relatorioDeAtendimento({ periodo: lerPeriodo({ periodo: "mes", ref: "2030-04" }, "2030-04-10"), servico: s.id }, { quem: atd, agora: HOJE });
    expect(abril.total.realizados).toBe(0);
  });

  it("conta pelo dia do atendimento: presença registrada e cancelamento feitos em outro mês não mudam o mês", async () => {
    const { atd, s, ana } = await cenario();
    const id = await existente(s.id, ana.id, naBahia("2030-03-29", "08:00"), "concluido");
    await banco().update(agendamento).set({ presencaPor: atd.id, presencaEm: naBahia("2030-04-02", "09:00") }).where(eq(agendamento.id, id));
    const futuro = await existente(s.id, ana.id, naBahia("2030-05-06", "08:00"), "cancelado");
    await banco().update(agendamento).set({ canceladoEm: naBahia("2030-03-20", "10:00") }).where(eq(agendamento.id, futuro));

    const marco = await relatorioDeAtendimento({ periodo: MARCO, servico: s.id }, { quem: atd, agora: HOJE });
    const maio = await relatorioDeAtendimento({ periodo: lerPeriodo({ periodo: "mes", ref: "2030-05" }, "2030-04-10"), servico: s.id }, { quem: atd, agora: HOJE });
    expect(marco.total).toMatchObject({ realizados: 1, cancelados: 0 });
    expect(maio.total).toMatchObject({ realizados: 0, cancelados: 1 });
  });

  it("um atendimento remarcado de março para abril conta uma vez, em abril", async () => {
    const { atd, s, ana } = await cenario();
    const id = await existente(s.id, ana.id, naBahia("2030-03-28", "08:00"));
    await remarcarAgendamento({ id, inicio: naBahia("2030-04-15", "09:00").toISOString(), motivo: "Pediu outro dia" }, { quem: atd, agora: () => naBahia("2030-03-20", "10:00") });
    await banco().update(agendamento).set({ estado: "concluido", presencaPor: atd.id, presencaEm: naBahia("2030-04-15", "09:10") }).where(eq(agendamento.id, id));

    const marco = await relatorioDeAtendimento({ periodo: MARCO, servico: s.id }, { quem: atd, agora: () => naBahia("2030-04-20", "12:00") });
    const abril = await relatorioDeAtendimento({ periodo: lerPeriodo({ periodo: "mes", ref: "2030-04" }, "2030-04-20"), servico: s.id }, { quem: atd, agora: () => naBahia("2030-04-20", "12:00") });
    expect(marco.total.realizados).toBe(0);
    expect(abril.total.realizados).toBe(1);
  });

  it("compara com o mês anterior e diz com o quê", async () => {
    const { atd, s, ana } = await cenario();
    await concluido(s.id, ana.id, naBahia("2030-02-04", "08:00"), atd.id);
    await concluido(s.id, ana.id, naBahia("2030-03-04", "08:00"), atd.id);
    await concluido(s.id, ana.id, naBahia("2030-03-05", "08:00"), atd.id);
    const r = await relatorioDeAtendimento({ periodo: MARCO, servico: s.id }, { quem: atd, agora: HOJE });
    expect(r.comparacao).toEqual({ rotulo: "fevereiro", realizados: 1 });
  });

  it("a lista vem da mais recente para a mais antiga, em páginas", async () => {
    const { atd, s, ana } = await cenario();
    for (let i = 0; i < POR_PAGINA + 3; i++) await concluido(s.id, ana.id, new Date(naBahia("2030-03-04", "08:00").getTime() + i * 60 * 60_000), atd.id);
    const primeira = await relatorioDeAtendimento({ periodo: MARCO, servico: s.id }, { quem: atd, agora: HOJE });
    expect(primeira.lista).toMatchObject({ total: POR_PAGINA + 3, temMais: true });
    expect(primeira.lista.linhas).toHaveLength(POR_PAGINA);
    const inicios = primeira.lista.linhas.map((l) => l.inicio);
    expect(inicios).toEqual([...inicios].sort().reverse());
    const segunda = await relatorioDeAtendimento({ periodo: MARCO, servico: s.id, pagina: 2 }, { quem: atd, agora: HOJE });
    expect(segunda.lista).toMatchObject({ temMais: false });
    expect(segunda.lista.linhas).toHaveLength(POR_PAGINA + 3);
  });

  it("o dependente aparece com o titular e a matrícula do titular", async () => {
    const { atd, s, ana } = await cenario();
    await banco().update(pessoaAtendida).set({ matricula: crypto.randomUUID().slice(0, 8) }).where(eq(pessoaAtendida.id, ana.id));
    const filho = await novaPessoa(criados, { titularId: ana.id, celular: null });
    await concluido(s.id, filho.id, naBahia("2030-03-04", "08:00"), atd.id);
    const r = await relatorioDeAtendimento({ periodo: MARCO, servico: s.id }, { quem: atd, agora: HOJE });
    expect(r.lista.linhas[0]).toMatchObject({ pessoa: filho.nome, titular: ana.nome, matricula: expect.stringMatching(/.+/) });
  });
});

describe("relatório de atendimento: quem vê o quê (RN56, E69)", () => {
  it("o Atendimento vê os seus serviços e o servidor nega o serviço de outro e “todos”", async () => {
    const { atd, s, outro, ana } = await cenario();
    await concluido(outro.id, ana.id, naBahia("2030-03-04", "08:00"), atd.id);
    const meus = await relatorioDeAtendimento({ periodo: MARCO }, { quem: atd, agora: HOJE });
    expect(meus.escolha).toBe("meus");
    expect(meus.servicos.map((x) => x.id)).toEqual([s.id]);
    expect(meus.opcoes.map((x) => x.id)).toEqual([s.id]);
    await expect(relatorioDeAtendimento({ periodo: MARCO, servico: outro.id }, { quem: atd, agora: HOJE })).rejects.toBeInstanceOf(SemPermissao);
    await expect(relatorioDeAtendimento({ periodo: MARCO, servico: "todos" }, { quem: atd, agora: HOJE })).rejects.toBeInstanceOf(SemPermissao);
  });

  it("o Atendimento sem serviço vê a tela vazia, sem números de ninguém", async () => {
    const semServico = await membro(criados, "ATD");
    const r = await relatorioDeAtendimento({ periodo: MARCO }, { quem: semServico, agora: HOJE });
    expect(r.servicos).toEqual([]);
    expect(r.total.realizados).toBe(0);
  });

  it("ADM geral e ADM Atendimento veem todos; Comunicação não abre", async () => {
    const { s, outro } = await cenario();
    for (const perfil of ["ADM", "ADM_ATD"] as const) {
      const quem = await membro(criados, perfil);
      const r = await relatorioDeAtendimento({ periodo: MARCO }, { quem, agora: HOJE });
      expect(r.escolha).toBe("todos");
      expect(r.servicos.map((x) => x.id)).toEqual(expect.arrayContaining([s.id, outro.id]));
      expect((await relatorioDeAtendimento({ periodo: MARCO, servico: outro.id }, { quem, agora: HOJE })).servicos).toHaveLength(1);
    }
    for (const perfil of ["COM", "ADM_COM"] as const) {
      const quem = await membro(criados, perfil);
      await expect(relatorioDeAtendimento({ periodo: MARCO }, { quem, agora: HOJE })).rejects.toBeInstanceOf(SemPermissao);
    }
  });

  it("“meus” no endereço vale “todos” para o ADM geral e o ADM Atendimento", async () => {
    const { s, outro } = await cenario();
    for (const perfil of ["ADM", "ADM_ATD"] as const) {
      const quem = await membro(criados, perfil);
      const r = await relatorioDeAtendimento({ periodo: MARCO, servico: "meus" }, { quem, agora: HOJE });
      expect(r.escolha).toBe("todos");
      expect(r.servicos.map((x) => x.id)).toEqual(expect.arrayContaining([s.id, outro.id]));
    }
  });

  it("serviço que não existe", async () => {
    const adm = await membro(criados, "ADM");
    await expect(relatorioDeAtendimento({ periodo: MARCO, servico: crypto.randomUUID() }, { quem: adm, agora: HOJE })).rejects.toBeInstanceOf(ServicoNaoEncontrado);
    await expect(relatorioDeAtendimento({ periodo: MARCO, servico: "xyz" }, { quem: adm, agora: HOJE })).rejects.toBeInstanceOf(ServicoNaoEncontrado);
  });
});
