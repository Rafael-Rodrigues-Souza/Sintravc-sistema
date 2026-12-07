import { lerPeriodo, parametrosDoPeriodo } from "@/lib/agenda/relatorio/periodo";
import { somarDias } from "@/lib/datas";

import type { FiltrosDaAtividade } from "./consulta";

/** Os filtros da Atividade no endereço (E73): `?area=&acao=&pessoa=&servico=&atendida=` e o período dos Relatórios. */
export const CAMINHO_DA_ATIVIDADE = "/painel/atividade";

type Busca = Record<string, string | string[] | undefined>;

const texto = (valor: string | string[] | undefined) => (typeof valor === "string" && valor.trim() ? valor.trim().slice(0, 100) : undefined);

/** Sem período no endereço, a tela abre nos últimos 7 dias, como o Figma (E73). */
export const periodoPadraoDaAtividade = (hoje: string) => ({ tipo: "personalizado" as const, de: somarDias(hoje, -6), ate: hoje });

export function lerFiltros(busca: Busca, hoje: string): FiltrosDaAtividade {
  const periodo = texto(busca.periodo)
    ? lerPeriodo({ periodo: texto(busca.periodo), ref: texto(busca.ref), de: texto(busca.de), ate: texto(busca.ate) }, hoje)
    : periodoPadraoDaAtividade(hoje);
  const area = texto(busca.area);
  return {
    periodo,
    area,
    // A ação é da área escolhida: sem área, não vale.
    acao: area ? texto(busca.acao) : undefined,
    pessoa: texto(busca.pessoa),
    servico: texto(busca.servico),
    atendida: texto(busca.atendida),
  };
}

/** O endereço dos filtros. O período padrão não vai para o endereço. */
export function enderecoDaAtividade(f: FiltrosDaAtividade, hoje: string): string {
  const padrao = periodoPadraoDaAtividade(hoje);
  const ehPadrao = f.periodo.tipo === padrao.tipo && f.periodo.de === padrao.de && f.periodo.ate === padrao.ate;
  const busca = new URLSearchParams({
    ...(f.area ? { area: f.area } : {}),
    ...(f.area && f.acao ? { acao: f.acao } : {}),
    ...(f.pessoa ? { pessoa: f.pessoa } : {}),
    ...(f.servico ? { servico: f.servico } : {}),
    ...(f.atendida ? { atendida: f.atendida } : {}),
    ...(ehPadrao ? {} : parametrosDoPeriodo(f.periodo)),
  });
  const consulta = busca.toString();
  return consulta ? `${CAMINHO_DA_ATIVIDADE}?${consulta}` : CAMINHO_DA_ATIVIDADE;
}
