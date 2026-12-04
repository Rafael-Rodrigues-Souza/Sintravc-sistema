import { eq } from "drizzle-orm";

import { gerarPdfDeTabelas, type ColunaDoPdf } from "@/lib/arquivos/pdf-tabelas";
import { gerarXlsx, type Aba, type Celula } from "@/lib/arquivos/xlsx";
import { registrarAtividade } from "@/lib/atividade";
import { slugificar } from "@/lib/conteudos/publicar";
import { banco } from "@/lib/db";
import { pessoaEquipe } from "@/lib/db/schema";
import { bahiaEmCampos, dataHoraNaBahia, diaEmNumeros, somarDias } from "@/lib/datas";
import { SemPermissao } from "@/lib/permissoes";

import { lerRelatorio, linhasDaLista, realizadosPorChave, type Deps, type EntradaDoRelatorio, type LinhaDaLista } from "./dados";
import { diasEntre, parametrosDoPeriodo, type Periodo } from "./periodo";
import {
  comparecimento,
  ESCOLHA_MEUS,
  ESCOLHA_TODOS,
  numeroEmTexto,
  porcentagem,
  SECOES,
  temSecaoDeDados,
  type FormatoDoArquivo,
  type ListaDoRelatorio,
  type SecaoDoArquivo,
} from "./tipos";

/**
 * O Exportar dos Relatórios (RF66, E25, E69): o PDF ou a planilha gerados na hora, nunca guardados no servidor.
 * A leitura, a geração do arquivo e a Atividade ficam numa transação só: se a geração falhar, nada é registrado.
 * A lista vem de uma consulta só, ordenada por horário, sem limite de linhas.
 */

export class PedidoDeExportacaoInvalido extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "PedidoDeExportacaoInvalido";
  }
}

export type PedidoDeExportacao = EntradaDoRelatorio & { formato: FormatoDoArquivo; secoes: readonly SecaoDoArquivo[] };
export type ArquivoExportado = { bytes: Uint8Array; nome: string; tipo: string };

const TIPO_DO_ARQUIVO: Record<FormatoDoArquivo, string> = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

const OBSERVACAO = "Conta como realizado só o atendimento com presença registrada (Concluído). Os pendentes de registro ficam fora.";

/** Uma tabela do arquivo, igual no PDF (com as larguras) e na planilha (uma aba). */
type Tabela = { secao: SecaoDoArquivo; colunas: ColunaDoPdf[]; linhas: Celula[][]; total?: Celula[]; vazio: string };

export async function exportarRelatorio(pedido: PedidoDeExportacao, deps: Deps): Promise<ArquivoExportado> {
  // Na ordem da tela, sem repetir; a assinatura só existe no PDF.
  const secoes = SECOES.filter((s) => pedido.secoes.includes(s) && (pedido.formato === "pdf" || s !== "assinatura"));
  if (!temSecaoDeDados(secoes)) throw new PedidoDeExportacaoInvalido("Escolha pelo menos uma seção do relatório.");

  return banco().transaction(async (tx) => {
    const relatorio = await lerRelatorio(tx, pedido, deps);
    if (!relatorio.podeExportar) throw new SemPermissao("exportar", "relatorio");
    const { periodo, ids, intervalo } = relatorio;

    const listas: ListaDoRelatorio[] = [
      ...(secoes.includes("realizados") ? (["realizados"] as const) : []),
      ...(secoes.includes("faltas_cancelados") ? (["faltas", "cancelados"] as const) : []),
    ];
    const [linhas, porDia, [autor]] = await Promise.all([
      linhasDaLista(tx, ids, intervalo, { listas, ordem: "horario" }),
      secoes.includes("por_dia") ? realizadosPorChave(tx, ids, intervalo, "dia") : Promise.resolve(new Map<string, number>()),
      tx.select({ nome: pessoaEquipe.nome }).from(pessoaEquipe).where(eq(pessoaEquipe.id, deps.quem.id)),
    ]);

    const agora = deps.agora?.() ?? new Date();
    const nomeDaEscolha =
      relatorio.escolha === ESCOLHA_TODOS ? "Todos os serviços" : relatorio.escolha === ESCOLHA_MEUS ? "Meus serviços" : (relatorio.servicos[0]?.nome ?? "");
    const informacoes = [
      `Período: ${relatorio.rotulo} (${diaEmNumeros(periodo.de, { comAno: true })} a ${diaEmNumeros(periodo.ate, { comAno: true })})`,
      ...(relatorio.emAndamento ? [`O período ainda não terminou: os números vão até ${diaEmNumeros(relatorio.hoje, { comAno: true })}.`] : []),
      `Serviços: ${relatorio.servicos.map((s) => s.nome).join(", ") || "nenhum"}`,
      `Gerado em ${dataHoraNaBahia(agora)}${autor ? ` por ${autor.nome}` : ""}`,
    ];

    const tabelas = montarTabelas(secoes, relatorio, linhas, porDia);
    const titulo = "SINTRAVC · Relatório de atendimentos";
    const bytes =
      pedido.formato === "pdf"
        ? await gerarPdfDeTabelas({
            titulo,
            informacoes,
            observacao: OBSERVACAO,
            assinatura: secoes.includes("assinatura"),
            tabelas: tabelas.map((t) => ({
              titulo: TITULO_DA_SECAO[t.secao],
              colunas: t.colunas,
              linhas: t.linhas.map(emTexto),
              total: t.total && emTexto(t.total),
              vazio: t.vazio,
            })),
          })
        : gerarXlsx([
            { nome: "Relatório", linhas: [[titulo], ...informacoes.map((i) => [i]), [OBSERVACAO]] },
            ...tabelas.map((t): Aba => ({ nome: TITULO_DA_SECAO[t.secao], linhas: [t.colunas.map((c) => c.nome), ...t.linhas, ...(t.total ? [t.total] : [])] })),
          ]);

    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: deps.quem.id },
      acao: "relatorio.exportar",
      area: "agenda",
      alvo: {
        tipo: "relatorio",
        id: `${Object.values(parametrosDoPeriodo(periodo)).join(":")}:${relatorio.escolha}`,
        rotulo: `Relatório de atendimentos · ${relatorio.rotulo} · ${nomeDaEscolha}`,
      },
      detalhe: {
        de: periodo.de,
        ate: periodo.ate,
        servicos: relatorio.servicos.map(({ id, nome }) => ({ id, nome })),
        formato: pedido.formato,
        secoes,
        linhas: linhas.length,
      },
    });

    const servicoNoNome = relatorio.escolha === ESCOLHA_TODOS || relatorio.escolha === ESCOLHA_MEUS ? "" : `-${slugificar(nomeDaEscolha, "servico")}`;
    return {
      bytes,
      nome: `relatorio-atendimentos-${referenciaNoNome(periodo)}${servicoNoNome}.${pedido.formato}`,
      tipo: TIPO_DO_ARQUIVO[pedido.formato],
    };
  });
}

/** O título de cada seção no PDF e o nome da aba na planilha. */
const TITULO_DA_SECAO: Record<SecaoDoArquivo, string> = {
  resumo: "Resumo por serviço",
  por_dia: "Total por dia",
  realizados: "Atendimentos realizados",
  faltas_cancelados: "Faltas e cancelamentos",
  assinatura: "Assinatura",
};

/** "2026-11", "2026-11-05", "2026" ou "2026-11-01-a-2026-11-20". */
function referenciaNoNome(periodo: Periodo): string {
  switch (periodo.tipo) {
    case "dia":
      return periodo.de;
    case "mes":
      return periodo.de.slice(0, 7);
    case "ano":
      return periodo.de.slice(0, 4);
    case "personalizado":
      return `${periodo.de}-a-${periodo.ate}`;
  }
}

const emTexto = (linha: Celula[]) => linha.map((c) => (typeof c === "number" ? numeroEmTexto(c) : (c ?? "")));

type Relatorio = Awaited<ReturnType<typeof lerRelatorio>>;

function montarTabelas(secoes: SecaoDoArquivo[], relatorio: Relatorio, linhas: LinhaDaLista[], porDia: Map<string, number>): Tabela[] {
  const tabelas: Tabela[] = [];
  const { total, periodo } = relatorio;

  if (secoes.includes("resumo")) {
    tabelas.push({
      secao: "resumo",
      colunas: [
        { nome: "Serviço", largura: 0.28 },
        { nome: "Realizados", largura: 0.1, direita: true },
        { nome: "Faltas", largura: 0.08, direita: true },
        { nome: "Cancelados pela equipe", largura: 0.16, direita: true },
        { nome: "Cancelados por bloqueio", largura: 0.16, direita: true },
        { nome: "Comparecimento", largura: 0.12, direita: true },
        { nome: "Pessoas", largura: 0.1, direita: true },
      ],
      linhas: relatorio.porServico.map((s) => [
        s.indisponivel ? `${s.nome} (indisponível)` : s.nome,
        s.realizados,
        s.faltas,
        s.canceladosEquipe,
        s.canceladosBloqueio,
        porcentagem(comparecimento(s)),
        s.pessoas,
      ]),
      total: ["Total", total.realizados, total.faltas, total.canceladosEquipe, total.canceladosBloqueio, porcentagem(comparecimento(total)), total.pessoas],
      vazio: "Nenhum serviço neste relatório.",
    });
  }

  if (secoes.includes("por_dia")) {
    const dias = Array.from({ length: diasEntre(periodo.de, periodo.ate) }, (_, i) => somarDias(periodo.de, i));
    tabelas.push({
      secao: "por_dia",
      colunas: [
        { nome: "Dia", largura: 0.2 },
        { nome: "Realizados", largura: 0.12, direita: true },
      ],
      linhas: dias.map((dia) => [diaEmNumeros(dia, { comAno: true }), porDia.get(dia) ?? 0]),
      total: ["Total", total.realizados],
      vazio: "Nenhum dia neste período.",
    });
  }

  const quando = (l: LinhaDaLista) => {
    const { data, hora } = bahiaEmCampos(l.inicio);
    return [diaEmNumeros(data, { comAno: true }), hora];
  };

  if (secoes.includes("realizados")) {
    tabelas.push({
      secao: "realizados",
      colunas: [
        { nome: "Data", largura: 0.09 },
        { nome: "Hora", largura: 0.06 },
        { nome: "Serviço", largura: 0.21 },
        { nome: "Pessoa", largura: 0.2 },
        { nome: "Dependente de", largura: 0.15 },
        { nome: "Matrícula", largura: 0.08 },
        { nome: "Registrado por", largura: 0.13 },
        { nome: "Exceção ao limite", largura: 0.08 },
      ],
      linhas: linhas
        .filter((l) => l.estado === "concluido")
        .map((l) => [...quando(l), l.servico, l.pessoa, l.titular, l.matricula, l.registradoPor, l.excecao ? "Sim" : ""]),
      vazio: "Nenhum atendimento realizado neste período.",
    });
  }

  if (secoes.includes("faltas_cancelados")) {
    tabelas.push({
      secao: "faltas_cancelados",
      colunas: [
        { nome: "Data", largura: 0.08 },
        { nome: "Hora", largura: 0.05 },
        { nome: "Serviço", largura: 0.16 },
        { nome: "Pessoa", largura: 0.16 },
        { nome: "Dependente de", largura: 0.11 },
        { nome: "Matrícula", largura: 0.07 },
        { nome: "Situação", largura: 0.07 },
        { nome: "Registrou ou cancelou", largura: 0.14 },
        { nome: "Motivo", largura: 0.16 },
      ],
      linhas: linhas
        .filter((l) => l.estado !== "concluido")
        .map((l) => [...quando(l), l.servico, l.pessoa, l.titular, l.matricula, l.estado === "faltou" ? "Faltou" : "Cancelado", l.registradoPor, l.motivo]),
      vazio: "Nenhuma falta nem cancelamento neste período.",
    });
  }
  return tabelas;
}
