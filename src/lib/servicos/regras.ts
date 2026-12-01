/**
 * Regras puras do cadastro de serviços (E66): conferência dos campos e das faixas, e o resumo dos
 * horários que o site mostra. Rodam no navegador e no servidor (a mesma conferência nos dois).
 *
 * Limites técnicos, fora do Parametro (E66): proteções contra erro de digitação (tamanho dos textos,
 * duração de 5 a 480 min, capacidade até 50, limite mensal até 31). A regra do sindicato é o valor que
 * o ADM preenche em cada serviço. O banco confere os mesmos números (checks em `schema/servico.ts`).
 */
export const NOME_MAX = 80;
export const DESCRICAO_MAX = 500;
export const LOCAL_MAX = 120;
export const DURACAO_MIN = 5;
export const DURACAO_MAX = 480;
export const CAPACIDADE_MAX = 50;
export const LIMITE_MAX = 31;

/** Ícones que o ADM pode escolher (nome do lucide-react). O site e o painel resolvem pelo nome. */
export const ICONES_DE_SERVICO = [
  "Scale",
  "Stethoscope",
  "Scissors",
  "Bus",
  "HeartPulse",
  "Smile",
  "Eye",
  "Pill",
  "FileText",
  "GraduationCap",
  "Briefcase",
  "Users",
] as const;
export type IconeDeServico = (typeof ICONES_DE_SERVICO)[number];

/** O nome de cada ícone, para o leitor de tela no seletor. */
export const NOME_DO_ICONE: Record<IconeDeServico, string> = {
  Scale: "Balança",
  Stethoscope: "Estetoscópio",
  Scissors: "Tesoura",
  Bus: "Ônibus",
  HeartPulse: "Coração",
  Smile: "Sorriso",
  Eye: "Olho",
  Pill: "Remédio",
  FileText: "Documento",
  GraduationCap: "Formatura",
  Briefcase: "Maleta",
  Users: "Pessoas",
};

export const ehIconeDeServico = (nome: string): nome is IconeDeServico => (ICONES_DE_SERVICO as readonly string[]).includes(nome);

/** Dias da semana como o banco guarda: 0 = domingo … 6 = sábado. A tela segue de segunda a domingo. */
export const DIAS_NA_TELA = [1, 2, 3, 4, 5, 6, 0] as const;
export const NOME_DO_DIA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"] as const;
export const DIA_CURTO = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

/** Uma faixa de atendimento: dia da semana e horas "HH:MM" (hora local da Bahia). */
export type Faixa = { diaSemana: number; inicio: string; fim: string };

/** O que a tela envia. Números vazios chegam como null. */
export type CamposServico = {
  nome: string;
  descricao: string;
  icone: string;
  duracaoMin: number | null;
  capacidade: number | null;
  /** null = sem limite. */
  limiteMensal: number | null;
  local: string;
  abertoNoSite: boolean;
  indisponivel: boolean;
  responsaveisIds: string[];
  horarios: Faixa[];
};

/** Os campos já conferidos e normalizados, prontos para gravar. */
export type DadosServico = {
  nome: string;
  descricao: string | null;
  icone: IconeDeServico;
  duracaoMin: number;
  capacidade: number;
  limiteMensal: number | null;
  local: string | null;
  abertoNoSite: boolean;
  indisponivel: boolean;
  responsaveisIds: string[];
  horarios: Faixa[];
};

/**
 * Quem altera cada campo (matriz `servico`, RN19, RN37). Funcionamento: o ADM e o ATD responsável.
 * Site: só o ADM (“abrir no site”). Cadastro: só o ADM.
 */
export const CAMPOS_DE_FUNCIONAMENTO = ["duracaoMin", "local", "horarios"] as const satisfies readonly (keyof DadosServico)[];
export const CAMPOS_DO_SITE = ["abertoNoSite"] as const satisfies readonly (keyof DadosServico)[];
export const CAMPOS_DO_CADASTRO = [
  "nome",
  "descricao",
  "icone",
  "capacidade",
  "limiteMensal",
  "indisponivel",
  "responsaveisIds",
] as const satisfies readonly (keyof DadosServico)[];

/** O campo da tela com o erro (para o foco e o `aria-describedby`). */
export type CampoDoServico = keyof CamposServico | `horario-${number}`;

export type Conferencia = { ok: true; dados: DadosServico } | { ok: false; mensagem: string; campo?: CampoDoServico };

/** Erro de regra do serviço, com o campo da tela. */
export class ErroServico extends Error {
  constructor(
    message: string,
    readonly campo?: CampoDoServico,
  ) {
    super(message);
    this.name = "ErroServico";
  }
}

export const servicoNaoEncontrado = () => new ErroServico("Este serviço não existe mais. Atualize a página.");

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "08:00:00" (do banco) ou "08:00" → "08:00". Null se não for uma hora válida. */
export function normalizarHora(hora: string): string | null {
  const curta = hora.trim().slice(0, 5);
  return HORA.test(curta) ? curta : null;
}

/** Uma faixa lida do banco: o `time` volta como "08:00:00" e vira "08:00", como no formulário. */
export function faixaDoBanco(l: { diaSemana: number; inicio: string; fim: string }): Faixa {
  return { diaSemana: l.diaSemana, inicio: normalizarHora(l.inicio) ?? l.inicio, fim: normalizarHora(l.fim) ?? l.fim };
}

const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

/** As faixas em ordem (dia na ordem da tela, depois início), para comparar e mostrar. */
export function ordenarFaixas(faixas: readonly Faixa[]): Faixa[] {
  const ordemDoDia = (dia: number) => DIAS_NA_TELA.indexOf(dia as (typeof DIAS_NA_TELA)[number]);
  return [...faixas].sort((a, b) => ordemDoDia(a.diaSemana) - ordemDoDia(b.diaSemana) || minutos(a.inicio) - minutos(b.inicio));
}

/**
 * Confere as faixas: dia de 0 a 6, horas válidas, fim depois do início e, no mesmo dia, sem
 * sobreposição (uma faixa pode começar na hora em que a outra termina). Devolve as faixas em ordem.
 */
export function conferirFaixas(faixas: readonly Faixa[]): { ok: true; faixas: Faixa[] } | { ok: false; mensagem: string; campo: CampoDoServico } {
  const limpas: Faixa[] = [];
  for (const faixa of faixas) {
    const dia = faixa.diaSemana;
    if (!Number.isInteger(dia) || dia < 0 || dia > 6) return { ok: false, mensagem: "Escolha um dia da semana válido.", campo: "horarios" };
    const nome = NOME_DO_DIA[dia]!;
    const inicio = normalizarHora(faixa.inicio);
    const fim = normalizarHora(faixa.fim);
    if (!inicio || !fim) return { ok: false, mensagem: `${nome}: preencha o início e o fim de cada faixa.`, campo: `horario-${dia}` };
    if (minutos(fim) <= minutos(inicio)) return { ok: false, mensagem: `${nome}: o fim tem de ser depois do início.`, campo: `horario-${dia}` };
    limpas.push({ diaSemana: dia, inicio, fim });
  }
  const ordenadas = ordenarFaixas(limpas);
  for (let i = 1; i < ordenadas.length; i++) {
    const antes = ordenadas[i - 1]!;
    const agora = ordenadas[i]!;
    if (antes.diaSemana === agora.diaSemana && minutos(agora.inicio) < minutos(antes.fim)) {
      return { ok: false, mensagem: `${NOME_DO_DIA[agora.diaSemana]}: as faixas não podem se sobrepor.`, campo: `horario-${agora.diaSemana}` };
    }
  }
  return { ok: true, faixas: ordenadas };
}

const inteiroEntre = (n: number | null, min: number, max: number): n is number => n !== null && Number.isInteger(n) && n >= min && n <= max;

/** Confere e normaliza o que a tela enviou (RF61, RF62, E66). */
export function conferirCampos(c: CamposServico): Conferencia {
  const nome = c.nome.trim();
  if (!nome) return { ok: false, mensagem: "Informe o nome do serviço.", campo: "nome" };
  if (nome.length > NOME_MAX) return { ok: false, mensagem: `O nome pode ter até ${NOME_MAX} caracteres.`, campo: "nome" };
  const descricao = c.descricao.trim();
  if (descricao.length > DESCRICAO_MAX) return { ok: false, mensagem: `A descrição pode ter até ${DESCRICAO_MAX} caracteres.`, campo: "descricao" };
  if (!ehIconeDeServico(c.icone)) return { ok: false, mensagem: "Escolha um ícone.", campo: "icone" };
  if (!inteiroEntre(c.duracaoMin, DURACAO_MIN, DURACAO_MAX)) {
    return { ok: false, mensagem: `A duração vai de ${DURACAO_MIN} a ${DURACAO_MAX} minutos.`, campo: "duracaoMin" };
  }
  if (!inteiroEntre(c.capacidade, 1, CAPACIDADE_MAX)) {
    return { ok: false, mensagem: `Os atendimentos ao mesmo tempo vão de 1 a ${CAPACIDADE_MAX}.`, campo: "capacidade" };
  }
  if (c.limiteMensal !== null && !inteiroEntre(c.limiteMensal, 1, LIMITE_MAX)) {
    return { ok: false, mensagem: `O limite por mês vai de 1 a ${LIMITE_MAX}.`, campo: "limiteMensal" };
  }
  const local = c.local.trim();
  if (local.length > LOCAL_MAX) return { ok: false, mensagem: `O local pode ter até ${LOCAL_MAX} caracteres.`, campo: "local" };
  const faixas = conferirFaixas(c.horarios);
  if (!faixas.ok) return faixas;
  return {
    ok: true,
    dados: {
      nome,
      descricao: descricao || null,
      icone: c.icone,
      duracaoMin: c.duracaoMin,
      capacidade: c.capacidade,
      limiteMensal: c.limiteMensal,
      local: local || null,
      abertoNoSite: c.abertoNoSite,
      indisponivel: c.indisponivel,
      responsaveisIds: [...new Set(c.responsaveisIds)].sort(),
      horarios: faixas.faixas,
    },
  };
}

// --- Textos ---------------------------------------------------------------------------------

/** "08:00" → "8h"; "08:30" → "8h30". */
export function horaEmTexto(hora: string): string {
  const h = Number(hora.slice(0, 2));
  const m = hora.slice(3, 5);
  return m === "00" ? `${h}h` : `${h}h${m}`;
}

/** ["a", "b", "c"] → "a, b e c". */
function juntar(partes: string[]): string {
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}`;
}

/** Os dias de um grupo, em sequências: 3 ou mais seguidos viram "Seg a sex". */
function diasEmTexto(dias: number[]): string {
  const posicoes = dias.map((d) => DIAS_NA_TELA.indexOf(d as (typeof DIAS_NA_TELA)[number])).sort((a, b) => a - b);
  const sequencias: number[][] = [];
  for (const p of posicoes) {
    const ultima = sequencias.at(-1);
    if (ultima && ultima.at(-1) === p - 1) ultima.push(p);
    else sequencias.push([p]);
  }
  const nome = (p: number) => DIA_CURTO[DIAS_NA_TELA[p]!];
  const partes = sequencias.flatMap((s) => (s.length >= 3 ? [`${nome(s[0]!)} a ${nome(s.at(-1)!).toLowerCase()}`] : s.map(nome)));
  return juntar(partes.map((p, i) => (i === 0 ? p : p.toLowerCase())));
}

/** As faixas de um dia em texto: "8h às 12h e 14h às 17h" (em ordem, mesmo com hora incompleta). */
export function faixasEmTexto(faixas: readonly Faixa[]): string {
  const validas = faixas.filter((f) => normalizarHora(f.inicio) && normalizarHora(f.fim));
  return juntar(ordenarFaixas(validas).map((f) => `${horaEmTexto(f.inicio)} às ${horaEmTexto(f.fim)}`));
}

/**
 * Os horários como o site mostra (E66): os dias com as mesmas faixas ficam juntos.
 * Ex.: ["Seg a sex · 8h às 12h e 14h às 17h", "Sáb · 8h às 12h"]. Sem faixas, lista vazia.
 */
export function resumoDosHorarios(faixas: readonly Faixa[]): string[] {
  const porDia = new Map<number, string>();
  for (const f of ordenarFaixas(faixas)) {
    const texto = `${horaEmTexto(f.inicio)} às ${horaEmTexto(f.fim)}`;
    porDia.set(f.diaSemana, porDia.has(f.diaSemana) ? `${porDia.get(f.diaSemana)}|${texto}` : texto);
  }
  const grupos = new Map<string, number[]>();
  for (const dia of DIAS_NA_TELA) {
    const chave = porDia.get(dia);
    if (chave === undefined) continue;
    grupos.set(chave, [...(grupos.get(chave) ?? []), dia]);
  }
  return [...grupos].map(([chave, dias]) => `${diasEmTexto(dias)} · ${juntar(chave.split("|"))}`);
}

/** "30 min", "1 h", "1 h 30 min". */
export function duracaoEmTexto(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** "Sem limite" ou "2 por mês". */
export function limiteEmTexto(limite: number | null): string {
  return limite === null ? "Sem limite" : `${limite} por mês`;
}
