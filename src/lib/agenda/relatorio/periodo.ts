import { ANO_MINIMO, bahiaParaUtc, diaEmNumeros, somarDias } from "@/lib/datas";
import {
  anoMesDia,
  comDoisDigitos,
  doAno,
  doDia,
  doMes,
  ehDiaValido,
  PERSONALIZADO_MAXIMO_DIAS,
  ultimoDiaDoMes,
  type Periodo,
  type TipoDePeriodo,
} from "@/lib/periodo";

/**
 * O período dos Relatórios (RF65, E69): a leitura da URL, a comparação, o gráfico e os rótulos. O tipo e a
 * montagem de cada período ficam em `@/lib/periodo`, comum com a Agenda.
 */
/** Até quantos dias o gráfico mostra barra por dia; acima disso, por mês (E69). */
export const GRAFICO_POR_DIA_ATE = 62;

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const DIA_MS = 24 * 60 * 60 * 1000;


/** Quantos dias vão de `de` até `ate`, os dois incluídos. */
export function diasEntre(de: string, ate: string): number {
  return Math.round((meiaNoiteUtc(ate) - meiaNoiteUtc(de)) / DIA_MS) + 1;
}
/** O dia como milissegundos da meia-noite UTC (só para contar dias entre datas). */
function meiaNoiteUtc(dia: string): number {
  const [ano, mes, d] = anoMesDia(dia);
  return Date.UTC(ano, mes - 1, d);
}

/** O período padrão: o mês de hoje. */
export const periodoPadrao = (hoje: string): Periodo => doMes(anoMesDia(hoje)[0], anoMesDia(hoje)[1]);

export type ParametrosDoPeriodo = { periodo?: string; ref?: string; de?: string; ate?: string };

/**
 * Lê o período da URL: `?periodo=dia&ref=2026-10-28`, `?periodo=mes&ref=2026-10`, `?periodo=ano&ref=2026` ou
 * `?periodo=personalizado&de=2026-10-01&ate=2026-10-15`. O que não fizer sentido (inclusive ano antes de
 * ANO_MINIMO) vira o padrão do tipo: o dia de hoje, o ano de hoje ou o mês de hoje; o personalizado invertido
 * é desvirado e o longo demais é cortado em PERSONALIZADO_MAXIMO_DIAS.
 */
export function lerPeriodo(p: ParametrosDoPeriodo, hoje: string): Periodo {
  switch (p.periodo) {
    case "dia":
      return doDia(ehDiaValido(p.ref) ? p.ref : hoje);
    case "mes": {
      const m = /^(\d{4})-(\d{2})$/.exec(p.ref ?? "");
      const mes = m ? Number(m[2]) : 0;
      return m && Number(m[1]) >= ANO_MINIMO && mes >= 1 && mes <= 12 ? doMes(Number(m[1]), mes) : periodoPadrao(hoje);
    }
    case "ano": {
      const m = /^(\d{4})$/.exec(p.ref ?? "");
      return m && Number(m[1]) >= ANO_MINIMO ? doAno(Number(m[1])) : doAno(anoMesDia(hoje)[0]);
    }
    case "personalizado": {
      if (!ehDiaValido(p.de) || !ehDiaValido(p.ate)) return periodoPadrao(hoje);
      const [de, ate] = p.de <= p.ate ? [p.de, p.ate] : [p.ate, p.de];
      const corte = somarDias(de, PERSONALIZADO_MAXIMO_DIAS - 1);
      return { tipo: "personalizado", de, ate: ate > corte ? corte : ate };
    }
    default:
      return periodoPadrao(hoje);
  }
}

/** O período como parâmetros da URL (o contrário de lerPeriodo). */
export function parametrosDoPeriodo(periodo: Periodo): Record<string, string> {
  switch (periodo.tipo) {
    case "dia":
      return { periodo: "dia", ref: periodo.de };
    case "mes":
      return { periodo: "mes", ref: periodo.de.slice(0, 7) };
    case "ano":
      return { periodo: "ano", ref: periodo.de.slice(0, 4) };
    case "personalizado":
      return { periodo: "personalizado", de: periodo.de, ate: periodo.ate };
  }
}

/** O período no nome do arquivo e na Atividade: "2026-11", "2026-11-05", "2026" ou "2026-11-01-a-2026-11-20". */
export function referenciaDoPeriodo(periodo: Periodo): string {
  return Object.entries(parametrosDoPeriodo(periodo))
    .filter(([nome]) => nome !== "periodo")
    .map(([, valor]) => valor)
    .join("-a-");
}

/** O mesmo tipo de período que contém `hoje` (ao trocar Dia/Mês/Ano na tela, parte do dia de referência). */
export function periodoDoTipo(tipo: TipoDePeriodo, referencia: string, atual?: Periodo): Periodo {
  const [ano, mes] = anoMesDia(referencia);
  switch (tipo) {
    case "dia":
      return { tipo, de: referencia, ate: referencia };
    case "mes":
      return doMes(ano, mes);
    case "ano":
      return doAno(ano);
    case "personalizado":
      return { tipo, de: atual?.de ?? `${ano}-${comDoisDigitos(mes)}-01`, ate: atual?.ate ?? referencia };
  }
}

/** O período vizinho (a comparação usa o anterior): o dia, o mês ou o ano antes (−1) ou depois (+1); o personalizado anda o próprio tamanho. */
export function periodoVizinho(periodo: Periodo, passo: -1 | 1): Periodo {
  const [ano, mes] = anoMesDia(periodo.de);
  switch (periodo.tipo) {
    case "dia": {
      const dia = somarDias(periodo.de, passo);
      return { tipo: "dia", de: dia, ate: dia };
    }
    case "mes": {
      const indice = ano * 12 + (mes - 1) + passo;
      return doMes(Math.floor(indice / 12), (indice % 12) + 1);
    }
    case "ano":
      return doAno(ano + passo);
    case "personalizado": {
      const tamanho = diasEntre(periodo.de, periodo.ate);
      return { tipo: "personalizado", de: somarDias(periodo.de, passo * tamanho), ate: somarDias(periodo.ate, passo * tamanho) };
    }
  }
}

/** Um trecho de tempo em instantes UTC: começa em `inicio` (incluído) e vai até `fim` (de fora). */
export type Intervalo = { inicio: Date; fim: Date };

/** O período em instantes UTC: [00h00 de `de`, 00h00 do dia seguinte a `ate`) na Bahia (RNF06). */
export function intervaloUtc(periodo: Pick<Periodo, "de" | "ate">): Intervalo {
  return { inicio: bahiaParaUtc(periodo.de, "00:00")!, fim: bahiaParaUtc(somarDias(periodo.ate, 1), "00:00")! };
}

/** Se o período ainda não terminou: hoje está dentro dele (R17, o aviso do Exportar). */
export const incluiHoje = (periodo: Periodo, hoje: string) => periodo.de <= hoje && hoje <= periodo.ate;

/** Como o gráfico agrupa: por dia, por mês ou sem gráfico (no Dia). */
export function agrupamentoDoGrafico(periodo: Periodo): "dia" | "mes" | null {
  if (periodo.tipo === "dia") return null;
  if (periodo.tipo === "ano") return "mes";
  return diasEntre(periodo.de, periodo.ate) <= GRAFICO_POR_DIA_ATE ? "dia" : "mes";
}

/** "5 de novembro" (sem o ano). */
const diaEMes = (dia: string) => `${anoMesDia(dia)[2]} de ${MESES[anoMesDia(dia)[1] - 1]}`;

/**
 * Um trecho de dias por extenso: "3 de dezembro", "1 a 4 de novembro", "28 de setembro a 4 de outubro"
 * e, entre anos diferentes, com os anos: "20 de dezembro de 2025 a 4 de janeiro de 2026".
 */
export function trechoPorExtenso(de: string, ate: string, { comAno = false }: { comAno?: boolean } = {}): string {
  const [anoDe, mesDe, diaDe] = anoMesDia(de);
  const [anoAte, mesAte] = anoMesDia(ate);
  const ano = comAno ? ` de ${anoAte}` : "";
  if (de === ate) return `${diaEMes(de)}${ano}`;
  if (anoDe !== anoAte) return `${diaEMes(de)} de ${anoDe} a ${diaEMes(ate)} de ${anoAte}`;
  if (mesDe === mesAte) return `${diaDe} a ${diaEMes(ate)}${ano}`;
  return `${diaEMes(de)} a ${diaEMes(ate)}${ano}`;
}

/** O título do período na tela e no arquivo: "Outubro de 2026", "2026", "28 de outubro de 2026", "1 a 15 de outubro de 2026". */
export function rotuloDoPeriodo(periodo: Periodo): string {
  const [ano, mes] = anoMesDia(periodo.de);
  switch (periodo.tipo) {
    case "mes":
      return `${MESES[mes - 1]!.charAt(0).toUpperCase()}${MESES[mes - 1]!.slice(1)} de ${ano}`;
    case "ano":
      return String(ano);
    default:
      return trechoPorExtenso(periodo.de, periodo.ate, { comAno: true });
  }
}

/** O período em números, para a linha de informação: "01/10 a 28/10/2026". */
export function periodoEmNumeros(de: string, ate: string): string {
  return de === ate ? diaEmNumeros(de, { comAno: true }) : `${diaEmNumeros(de)} a ${diaEmNumeros(ate, { comAno: true })}`;
}

export type Comparacao = { de: string; ate: string; rotulo: string };

/**
 * Com o que os Realizados se comparam (E69): o período anterior do mesmo tipo (o dia, o mês ou o ano antes;
 * no personalizado, o mesmo número de dias logo antes). Se o período atual ainda não terminou, compara só o
 * mesmo número de dias desde o começo do anterior (1 a 4/12 × 1 a 4/11), sem passar do fim dele.
 * Um período todo no futuro não tem comparação.
 */
export function comparacaoDoPeriodo(periodo: Periodo, hoje: string): Comparacao | null {
  if (periodo.de > hoje) return null;
  const anterior = periodo.tipo === "personalizado" ? personalizadoAnterior(periodo) : periodoVizinho(periodo, -1);
  if (!incluiHoje(periodo, hoje) || periodo.tipo === "dia") {
    return { de: anterior.de, ate: anterior.ate, rotulo: rotuloDoAnterior(anterior, periodo) };
  }
  const ate = periodo.tipo === "personalizado" ? personalizadoAteHoje(periodo, anterior, hoje) : mesmaDataNoAnterior(hoje, anterior);
  return { de: anterior.de, ate, rotulo: trechoPorExtenso(anterior.de, ate, { comAno: periodo.tipo === "ano" }) };
}

/**
 * No mês e no ano, a mesma data dentro do período anterior (4/12/2028 → 4/12/2027; 31/03 → 28/02; 29/02 → 28/02):
 * contar dias erraria um dia no ano bissexto.
 */
function mesmaDataNoAnterior(hoje: string, anterior: Periodo): string {
  const [anoAnterior, mesAnterior] = anoMesDia(anterior.de);
  const [, mesDeHoje, diaDeHoje] = anoMesDia(hoje);
  const mes = anterior.tipo === "ano" ? mesDeHoje : mesAnterior;
  const dia = Math.min(diaDeHoje, ultimoDiaDoMes(anoAnterior, mes));
  return `${anoAnterior}-${comDoisDigitos(mes)}-${comDoisDigitos(dia)}`;
}

/** No personalizado, os dias já passados, contados desde o começo do trecho anterior (que tem o mesmo tamanho). */
function personalizadoAteHoje(periodo: Periodo, anterior: Periodo, hoje: string): string {
  const fim = somarDias(anterior.de, diasEntre(periodo.de, hoje) - 1);
  return fim < anterior.ate ? fim : anterior.ate;
}

function personalizadoAnterior(periodo: Periodo): Periodo {
  const tamanho = diasEntre(periodo.de, periodo.ate);
  return { tipo: "personalizado", de: somarDias(periodo.de, -tamanho), ate: somarDias(periodo.de, -1) };
}

/** "setembro" (com o ano só se mudou: "dezembro de 2025"), "2025", "27 de outubro" ou o trecho do personalizado. */
function rotuloDoAnterior(anterior: Periodo, atual: Periodo): string {
  switch (anterior.tipo) {
    case "mes": {
      const nome = MESES[anoMesDia(anterior.de)[1] - 1]!;
      return anoMesDia(anterior.de)[0] === anoMesDia(atual.de)[0] ? nome : `${nome} de ${anoMesDia(anterior.de)[0]}`;
    }
    case "ano":
      return String(anoMesDia(anterior.de)[0]);
    case "dia":
      return diaEMes(anterior.de);
    case "personalizado":
      return trechoPorExtenso(anterior.de, anterior.ate);
  }
}

/** Os rótulos curtos do eixo: o dia ("5") ou o mês ("out"). */
export const rotuloDoEixo = (chave: string) => (chave.length === 7 ? MESES[Number(chave.slice(5, 7)) - 1]!.slice(0, 3) : String(Number(chave.slice(8, 10))));

/** As chaves do gráfico, do começo ao fim do período: um dia ("2026-10-05") ou um mês ("2026-10") por barra. */
export function chavesDoGrafico(periodo: Periodo): string[] {
  const agrupamento = agrupamentoDoGrafico(periodo);
  if (agrupamento === null) return [];
  if (agrupamento === "dia") return Array.from({ length: diasEntre(periodo.de, periodo.ate) }, (_, i) => somarDias(periodo.de, i));
  const chaves: string[] = [];
  let [ano, mes] = anoMesDia(periodo.de);
  const fim = periodo.ate.slice(0, 7);
  for (;;) {
    const chave = `${ano}-${comDoisDigitos(mes)}`;
    chaves.push(chave);
    if (chave >= fim) return chaves;
    mes += 1;
    if (mes > 12) [ano, mes] = [ano + 1, 1];
  }
}
