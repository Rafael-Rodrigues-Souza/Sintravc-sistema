import { and, asc, eq } from "drizzle-orm";
import { strFromU8, unzipSync } from "fflate";
import { getDocumentProxy } from "unpdf";
import { afterAll, describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { agendamento, atividade, pessoaAtendida, servico } from "@/lib/db/schema";
import { SemPermissao } from "@/lib/permissoes";
import { apagarCriados, existente, membro, novaPessoa, novosCriados, novoServico } from "@/testes/agenda";
import { naBahia } from "@/testes/datas";

import { exportarRelatorio, PedidoDeExportacaoInvalido } from "./exportar";
import { lerPeriodo } from "./periodo";

// Março de 2030, com o "hoje" em 10/04/2030, como no relatorio.int.test.ts.
const criados = novosCriados();
afterAll(() => apagarCriados(criados));

const HOJE = () => naBahia("2030-04-10", "12:00");
const MARCO = lerPeriodo({ periodo: "mes", ref: "2030-03" }, "2030-04-10");
const TUDO = ["resumo", "por_dia", "realizados", "faltas_cancelados", "assinatura"] as const;

const exportacoesDe = (pessoaId: string) =>
  banco()
    .select()
    .from(atividade)
    .where(and(eq(atividade.acao, "relatorio.exportar"), eq(atividade.atorId, pessoaId)))
    .orderBy(asc(atividade.id));

async function textoDoPdf(bytes: Uint8Array) {
  const doc = await getDocumentProxy(new Uint8Array(bytes));
  const partes: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const conteudo = await (await doc.getPage(n)).getTextContent();
    partes.push(conteudo.items.map((i) => ("str" in i ? i.str : "")).join(" "));
  }
  return partes.join("\n");
}

/** Um serviço com nome acentuado, uma pessoa “Conceição & <Cia> "Teste"” com 1 concluído e 1 falta, e 1 cancelado. */
async function cenario() {
  const atd = await membro(criados, "ATD");
  const s = await novoServico(criados, { responsaveis: [atd.id], dias: [0, 1, 2, 3, 4, 5, 6] });
  const nomeDoServico = `Salão de beleza ${s.id.slice(0, 4)}`;
  await banco().update(servico).set({ nome: nomeDoServico }).where(eq(servico.id, s.id));
  const pessoa = await novaPessoa(criados);
  const nome = `Conceição & <Cia> "Teste" ${pessoa.id.slice(0, 4)}`;
  await banco().update(pessoaAtendida).set({ nome }).where(eq(pessoaAtendida.id, pessoa.id));
  const id = await existente(s.id, pessoa.id, naBahia("2030-03-04", "08:00"), "concluido");
  await banco().update(agendamento).set({ presencaPor: atd.id, presencaEm: naBahia("2030-03-04", "08:30") }).where(eq(agendamento.id, id));
  await existente(s.id, pessoa.id, naBahia("2030-03-11", "08:00"), "faltou");
  await existente(s.id, pessoa.id, naBahia("2030-03-12", "08:00"), "cancelado");
  return { atd, s, nomeDoServico, nome };
}

describe("exportar o relatório (RF66, E25, E69)", () => {
  it("a planilha tem uma aba por seção, o cabeçalho e as linhas, com o XML escapado; a Atividade registra o pedido", async () => {
    const { atd, s, nomeDoServico, nome } = await cenario();
    const arquivo = await exportarRelatorio({ periodo: MARCO, servico: s.id, formato: "xlsx", secoes: TUDO }, { quem: atd, agora: HOJE });

    expect(arquivo.nome).toBe(`relatorio-atendimentos-2030-03-salao-de-beleza-${s.id.slice(0, 4)}.xlsx`);
    const partes = unzipSync(arquivo.bytes);
    const livro = strFromU8(partes["xl/workbook.xml"]!);
    // A assinatura só existe no PDF: a planilha fica com o Relatório e as 4 seções.
    expect([...livro.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1])).toEqual([
      "Relatório",
      "Resumo por serviço",
      "Total por dia",
      "Atendimentos realizados",
      "Faltas e cancelamentos",
    ]);
    const resumo = strFromU8(partes["xl/worksheets/sheet2.xml"]!);
    expect(resumo).toContain("Cancelados por bloqueio");
    expect(resumo).toContain(`${nomeDoServico}</t>`);
    const realizados = strFromU8(partes["xl/worksheets/sheet4.xml"]!);
    expect(realizados).toContain("<t xml:space=\"preserve\">Matrícula</t>");
    expect(realizados).toContain("04/03/2030");
    expect(realizados).toContain(nome.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replaceAll('"', "&quot;"));
    expect(strFromU8(partes["xl/worksheets/sheet5.xml"]!)).toContain("Faltou");

    const [registro] = await exportacoesDe(atd.id);
    expect(registro).toMatchObject({
      area: "agenda",
      alvoTipo: "relatorio",
      alvoId: `mes:2030-03:${s.id}`,
      alvoRotulo: `Relatório de atendimentos · Março de 2030 · ${nomeDoServico}`,
    });
    expect(registro!.detalhe).toEqual({
      de: "2030-03-01",
      ate: "2030-03-31",
      servicos: [{ id: s.id, nome: nomeDoServico }],
      formato: "xlsx",
      secoes: ["resumo", "por_dia", "realizados", "faltas_cancelados"],
      linhas: 3,
    });
  });

  it("o PDF sai com acentos e ç pela fonte padrão; o que ela não desenha vira “?”", async () => {
    const { atd, s, nomeDoServico } = await cenario();
    const pessoa = await novaPessoa(criados);
    await banco().update(pessoaAtendida).set({ nome: "João 🚌 Ônibus" }).where(eq(pessoaAtendida.id, pessoa.id));
    await existente(s.id, pessoa.id, naBahia("2030-03-05", "08:00"), "concluido");

    const arquivo = await exportarRelatorio({ periodo: MARCO, servico: s.id, formato: "pdf", secoes: TUDO }, { quem: atd, agora: HOJE });
    const texto = await textoDoPdf(arquivo.bytes);
    expect(texto).toContain("Relatório de atendimentos");
    expect(texto).toContain(nomeDoServico);
    expect(texto).toContain("Conceição");
    expect(texto).toContain("João ? Ônibus");
    expect(texto).toContain("Visto da diretoria");
    expect(arquivo.nome.endsWith(".pdf")).toBe(true);
  });

  it("sem as seções de lista, nenhum nome de pessoa vai para o arquivo", async () => {
    const { atd, s, nome } = await cenario();
    const arquivo = await exportarRelatorio({ periodo: MARCO, servico: s.id, formato: "pdf", secoes: ["resumo", "por_dia"] }, { quem: atd, agora: HOJE });
    expect(await textoDoPdf(arquivo.bytes)).not.toContain(nome.slice(0, 9));
  });

  it("o Atendimento não exporta o serviço de outro nem “todos”, e nada vai para a Atividade", async () => {
    const { atd } = await cenario();
    const deOutro = await novoServico(criados, { dias: [1] });
    await expect(exportarRelatorio({ periodo: MARCO, servico: deOutro.id, formato: "pdf", secoes: ["resumo"] }, { quem: atd, agora: HOJE })).rejects.toBeInstanceOf(SemPermissao);
    await expect(exportarRelatorio({ periodo: MARCO, servico: "todos", formato: "xlsx", secoes: ["resumo"] }, { quem: atd, agora: HOJE })).rejects.toBeInstanceOf(SemPermissao);
    // O Atendimento sem serviço também não exporta (não há relatório).
    const semServico = await membro(criados, "ATD");
    await expect(exportarRelatorio({ periodo: MARCO, formato: "pdf", secoes: ["resumo"] }, { quem: semServico, agora: HOJE })).rejects.toBeInstanceOf(SemPermissao);
    expect(await exportacoesDe(atd.id)).toEqual([]);
    expect(await exportacoesDe(semServico.id)).toEqual([]);
  });

  it("precisa de pelo menos uma seção com dados (a assinatura sozinha não vale)", async () => {
    const { atd, s } = await cenario();
    await expect(exportarRelatorio({ periodo: MARCO, servico: s.id, formato: "pdf", secoes: ["assinatura"] }, { quem: atd, agora: HOJE })).rejects.toBeInstanceOf(
      PedidoDeExportacaoInvalido,
    );
  });

  it("um ano inteiro (cerca de 3.000 atendimentos) sai em PDF e em planilha, sem limite de linhas e em tempo razoável", async () => {
    const adm = await membro(criados, "ADM_ATD");
    const s = await novoServico(criados, { dias: [0, 1, 2, 3, 4, 5, 6] });
    const pessoas = [await novaPessoa(criados), await novaPessoa(criados), await novaPessoa(criados)];
    const linhas: (typeof agendamento.$inferInsert)[] = [];
    for (let d = 0; d < 365; d++) {
      const dia = new Date(Date.UTC(2029, 0, 1 + d)).toISOString().slice(0, 10);
      for (let h = 0; h < 8; h++) {
        const inicio = naBahia(dia, `${String(8 + h).padStart(2, "0")}:00`);
        const estado = h === 7 ? "faltou" : "concluido";
        linhas.push({ servicoId: s.id, pessoaAtendidaId: pessoas[(d + h) % 3]!.id, inicio, fim: new Date(inicio.getTime() + 30 * 60_000), estado, origem: "balcao" });
      }
    }
    for (let i = 0; i < linhas.length; i += 1000) await banco().insert(agendamento).values(linhas.slice(i, i + 1000));
    const ano = lerPeriodo({ periodo: "ano", ref: "2029" }, "2030-04-10");

    for (const formato of ["pdf", "xlsx"] as const) {
      const comeco = performance.now();
      const arquivo = await exportarRelatorio({ periodo: ano, servico: s.id, formato, secoes: TUDO }, { quem: adm, agora: HOJE });
      expect(performance.now() - comeco).toBeLessThan(15_000);
      expect(arquivo.bytes.length).toBeGreaterThan(10_000);
    }
    const registros = await exportacoesDe(adm.id);
    expect(registros.map((r) => (r.detalhe as { linhas: number }).linhas)).toEqual([2920, 2920]);
  }, 60_000);
});
