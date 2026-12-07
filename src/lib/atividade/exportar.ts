import { gerarXlsx, type Celula } from "@/lib/arquivos/xlsx";
import { banco } from "@/lib/db";
import { bahiaEmCampos, dataHoraNaBahia, diaEmNumeros, horaComSegundosNaBahia } from "@/lib/datas";
import { exigir, NOME_DO_PERFIL, type QuemDaEquipe } from "@/lib/permissoes";

import { registrarAtividade } from ".";
import { registrosParaExportar, type FiltrosDaAtividade, type RegistroDaAtividade } from "./consulta";
import { nomeDaAcao, nomeDaArea, paresDoDetalhe } from "./textos";

/**
 * O Exportar da Atividade (E73, P7): a planilha com os filtros da tela, gerada na hora e nunca guardada. A leitura,
 * a geração e o registro `atividade.exportar` (com os filtros e quantas linhas) ficam numa transação só.
 */

export type ArquivoExportado = { bytes: Uint8Array; nome: string; tipo: string };

const CABECALHO = ["Data", "Hora", "Feito por", "Perfil", "Área", "Ação", "Item", "Motivo", "Detalhes"];

function linhaDaPlanilha(registro: RegistroDaAtividade): Celula[] {
  const quando = new Date(registro.quando);
  return [
    diaEmNumeros(bahiaEmCampos(quando).data, { comAno: true }),
    horaComSegundosNaBahia(quando),
    registro.ator.nome,
    registro.ator.perfil ? NOME_DO_PERFIL[registro.ator.perfil] : "",
    nomeDaArea(registro.area),
    nomeDaAcao(registro.acao),
    registro.alvoRotulo,
    registro.motivo ?? "",
    paresDoDetalhe(registro.detalhe)
      .map(({ rotulo, valor }) => `${rotulo}: ${valor}`)
      .join("; "),
  ];
}

export async function exportarAtividade(quem: QuemDaEquipe, filtros: FiltrosDaAtividade, agora: () => Date = () => new Date()): Promise<ArquivoExportado> {
  exigir(quem, "exportar", { tipo: "atividade" });
  const { periodo, ...outros } = filtros;
  const usados = Object.fromEntries(Object.entries(outros).filter(([, valor]) => valor));
  const periodoEmTexto = `${diaEmNumeros(periodo.de, { comAno: true })} a ${diaEmNumeros(periodo.ate, { comAno: true })}`;

  return banco().transaction(async (tx) => {
    const registros = await registrosParaExportar(tx, quem, filtros);
    const bytes = gerarXlsx([
      { nome: "Atividade", linhas: [CABECALHO, ...registros.map(linhaDaPlanilha)] },
      {
        nome: "Sobre",
        linhas: [["SINTRAVC · Atividade do painel"], [`Período: ${periodoEmTexto}`], [`Registros: ${registros.length}`], [`Gerado em ${dataHoraNaBahia(agora())}`]],
      },
    ]);
    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: quem.id },
      acao: "atividade.exportar",
      area: "atividade",
      alvo: { tipo: "atividade", id: `${periodo.de}:${periodo.ate}`, rotulo: `Atividade · ${periodoEmTexto}` },
      detalhe: { de: periodo.de, ate: periodo.ate, filtros: usados, linhas: registros.length },
    });
    return {
      bytes,
      nome: `atividade-${periodo.de}-a-${periodo.ate}.xlsx`,
      tipo: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    };
  });
}
