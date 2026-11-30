import { bahiaEmCampos, bahiaParaUtc, diaNaBahia, somarDias } from "@/lib/datas";

/**
 * Limites técnicos de tamanho, fora do Parametro, como no Rádio Chofer (E64). Os limites de regra
 * (descrição, “Como usar”, logo) vêm do Parametro.
 */
export const NOME_MAX = 80;
export const ENDERECO_MAX = 200;

export type EstadoParceiro = "rascunho" | "agendado" | "publicado" | "arquivado";

/** Os estados que valem para o site: o relógio decide se está no ar, vencido ou ainda por entrar. */
export const ESTADOS_PROGRAMADOS = ["agendado", "publicado"] as const;
export type EstadoProgramado = (typeof ESTADOS_PROGRAMADOS)[number];
export const estaProgramado = (estado: EstadoParceiro): estado is EstadoProgramado =>
  (ESTADOS_PROGRAMADOS as readonly string[]).includes(estado);

/** O “Começa em” ainda não chegou. */
export const comecaNoFuturo = (comecaEm: Date | null, agora: Date) => !!comecaEm && comecaEm.getTime() > agora.getTime();

/** O “Válido até” já passou (o vencimento é exclusivo: 00h00 do dia seguinte). */
export const jaVenceu = (venceEm: Date | null, agora: Date) => !!venceEm && venceEm.getTime() <= agora.getTime();
export type Publico = "associado" | "associado_dependentes";
export const PUBLICOS: readonly Publico[] = ["associado", "associado_dependentes"];

export const NOME_DO_PUBLICO: Record<Publico, string> = {
  associado: "Associado",
  associado_dependentes: "Associado e dependentes",
};

/**
 * Onde o parceiro está agora, pelo relógio (E64, como o E58). O `estado` gravado pode estar
 * atrasado, se a T06 ainda não rodou; a situação não: é ela que decide o site e as ações.
 * O vencido conta como arquivado, mesmo antes de a tarefa acertar o estado.
 */
export type Situacao = "rascunho" | "agendado" | "no_site" | "arquivado";

export type ComPeriodo = { estado: EstadoParceiro; comecaEm: Date | null; venceEm: Date | null };

export function situacaoDo(p: ComPeriodo, agora: Date): Situacao {
  if (!estaProgramado(p.estado)) return p.estado;
  if (jaVenceu(p.venceEm, agora)) return "arquivado";
  if (comecaNoFuturo(p.comecaEm, agora)) return "agendado";
  return "no_site";
}

/** As abas da lista do painel (E64). */
export const ABAS = ["todos", "no_site", "agendado", "rascunho", "arquivado"] as const;
export type Aba = (typeof ABAS)[number];
export const NOME_DA_ABA: Record<Aba, string> = {
  todos: "Todos",
  no_site: "No site",
  agendado: "Agendados",
  rascunho: "Rascunhos",
  arquivado: "Arquivados",
};

// --- Datas: dias no horário da Bahia ---------------------------------------------------------

/** “Começa em” (dia "2026-11-15") → o instante em que o dia começa na Bahia. */
export function inicioDoDia(dia: string): Date | null {
  return bahiaParaUtc(dia, "00:00");
}

/** “Válido até” (dia "2026-12-31") → o instante exclusivo em que vence: 00h00 do dia seguinte. */
export function vencimentoDoDia(dia: string): Date | null {
  if (!inicioDoDia(dia)) return null;
  return bahiaParaUtc(somarDias(dia, 1), "00:00");
}

/** O dia do “Começa em”, para o campo da tela ("2026-11-15"). */
export function diaDoComeco(comecaEm: Date): string {
  return bahiaEmCampos(comecaEm).data;
}

/** O dia do “Válido até”, a partir do vencimento exclusivo: o dia anterior. */
export function diaDoValidoAte(venceEm: Date): string {
  return bahiaEmCampos(new Date(venceEm.getTime() - 1)).data;
}

/** "31/12/2026", a partir do campo de dia. */
export function diaEmTexto(dia: string): string {
  const [ano, mes, d] = dia.split("-");
  return `${d}/${mes}/${ano}`;
}

/** O “Válido até” como a tela mostra ("31/12/2026"), a partir do vencimento exclusivo. */
export function validoAteEmTexto(venceEm: Date): string {
  return diaEmTexto(diaDoValidoAte(venceEm));
}

/** Quantos dias faltam para o último dia de validade: 0 = vence hoje (às 23h59). */
export function diasParaVencer(venceEm: Date, agora: Date): number {
  return diaNaBahia(new Date(venceEm.getTime() - 1)) - diaNaBahia(agora);
}

/** O parceiro no site entra no alerta P5: vence em até `limite` dias. */
export function venceEmBreve(p: ComPeriodo, agora: Date, limite: number): boolean {
  if (situacaoDo(p, agora) !== "no_site" || !p.venceEm) return false;
  return diasParaVencer(p.venceEm, agora) <= limite;
}

/** “vence hoje”, “vence amanhã”, “vence em 18 dias”. */
export function textoDoPrazo(dias: number): string {
  if (dias <= 0) return "vence hoje";
  if (dias === 1) return "vence amanhã";
  return `vence em ${dias} dias`;
}

// --- Textos ---------------------------------------------------------------------------------

/**
 * O selo do cartão (E64): segue a opção “Não divulgar o valor”. Com ela, “Desconto para associados”;
 * sem ela, “20% de desconto”. Sem percentual e sem a opção (só no rascunho), não há selo.
 */
export function textoDoDesconto(p: { descontoPct: number | null; descontoNaoDivulgado: boolean }): string | null {
  if (p.descontoNaoDivulgado) return "Desconto para associados";
  return p.descontoPct === null ? null : `${p.descontoPct}% de desconto`;
}

/** Endereço que é site: vira link (só http e https, nunca outro esquema). */
export function linkDoSite(enderecoOuSite: string | null): string | null {
  if (!enderecoOuSite) return null;
  const texto = enderecoOuSite.trim();
  if (!/^https?:\/\/[^\s]+$/i.test(texto)) return null;
  try {
    const url = new URL(texto);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** O botão principal do formulário (E64). */
export function botaoPrincipal(situacaoAntes: Situacao, comecaEm: Date | null, agora: Date): string {
  const futuro = comecaNoFuturo(comecaEm, agora);
  if ((situacaoAntes === "no_site" && !futuro) || (situacaoAntes === "agendado" && futuro)) return "Salvar alterações";
  return futuro ? "Agendar parceiro" : "Publicar parceiro";
}

// --- Conferência dos campos -------------------------------------------------------------------

export type CampoDoParceiro =
  | "nome"
  | "descricao"
  | "logo"
  | "categoria"
  | "desconto"
  | "comoUsar"
  | "publico"
  | "comecaEm"
  | "validoAte"
  | "enderecoOuSite";

/** Erro esperado dos parceiros: a mensagem vai direto para a tela, e o campo diz onde mostrar. */
export class ErroParceiro extends Error {
  constructor(
    mensagem: string,
    readonly campo?: CampoDoParceiro,
  ) {
    super(mensagem);
    this.name = "ErroParceiro";
  }
}

export const parceiroNaoEncontrado = () => new ErroParceiro("Este parceiro não existe mais. Atualize a página.");

/** “Salvar rascunho” ou “Publicar parceiro”/“Agendar parceiro”/“Salvar alterações”. */
export type ModoDeSalvar = "rascunho" | "publicar";

/** O que a tela manda: textos dos campos, como a pessoa digitou. Os dias no horário da Bahia. */
export type CamposParceiro = {
  nome: string;
  descricao: string;
  logoMidiaId: string;
  categoriaId: string;
  desconto: string;
  /** “Não divulgar o valor”: a empresa não deixa mostrar o percentual (E64). */
  descontoNaoDivulgado: boolean;
  comoUsar: string;
  publico: string;
  comecaEm: string;
  validoAte: string;
  enderecoOuSite: string;
};

export type DadosParceiro = {
  nome: string;
  descricao: string | null;
  logoMidiaId: string | null;
  categoriaId: string | null;
  descontoPct: number | null;
  descontoNaoDivulgado: boolean;
  comoUsar: string | null;
  publico: Publico;
  comecaEm: Date | null;
  venceEm: Date | null;
  enderecoOuSite: string | null;
};

export type LimitesDoParceiro = { descricaoMax: number; comoUsarMax: number };

export type Conferencia = { ok: true; dados: DadosParceiro } | { ok: false; campo: CampoDoParceiro; mensagem: string };

const vazioParaNull = (t: string) => (t.trim() ? t.trim() : null);
const erro = (campo: CampoDoParceiro, mensagem: string): Conferencia => ({ ok: false, campo, mensagem });

/**
 * Confere os campos (a mesma função na tela, antes de mandar, e no servidor). O rascunho pede só o
 * nome; publicar pede também o logo, a categoria e o desconto (o percentual, ou “Não divulgar o
 * valor”), e o “Válido até” não pode ter passado.
 */
export function conferirCampos(c: CamposParceiro, modo: ModoDeSalvar, limites: LimitesDoParceiro, agora: Date): Conferencia {
  const publicar = modo === "publicar";

  const nome = c.nome.trim();
  if (!nome) return erro("nome", "Informe o nome da empresa.");
  if (nome.length > NOME_MAX) return erro("nome", `O nome pode ter até ${NOME_MAX} caracteres.`);

  const descricao = vazioParaNull(c.descricao);
  if (descricao && descricao.length > limites.descricaoMax) {
    return erro("descricao", `A descrição pode ter até ${limites.descricaoMax} caracteres.`);
  }

  const logoMidiaId = vazioParaNull(c.logoMidiaId);
  if (publicar && !logoMidiaId) return erro("logo", "Escolha o logo da empresa.");

  const categoriaId = vazioParaNull(c.categoriaId);
  if (publicar && !categoriaId) return erro("categoria", "Escolha a categoria.");

  const descontoNaoDivulgado = c.descontoNaoDivulgado;
  let descontoPct: number | null = null;
  const desconto = c.desconto.trim().replace(/\s*%$/, "");
  if (descontoNaoDivulgado) {
    descontoPct = null;
  } else if (desconto) {
    descontoPct = Number(desconto);
    if (!/^\d{1,3}$/.test(desconto) || descontoPct > 100) return erro("desconto", "Use um número inteiro de 0 a 100.");
  } else if (publicar) {
    return erro("desconto", "Informe o desconto, de 0 a 100.");
  }

  const comoUsar = vazioParaNull(c.comoUsar);
  if (comoUsar && comoUsar.length > limites.comoUsarMax) {
    return erro("comoUsar", `O “Como usar” pode ter até ${limites.comoUsarMax} caracteres.`);
  }

  if (!PUBLICOS.includes(c.publico as Publico)) return erro("publico", "Escolha quem pode usar.");
  const publico = c.publico as Publico;

  let comecaEm: Date | null = null;
  if (c.comecaEm.trim()) {
    comecaEm = inicioDoDia(c.comecaEm.trim());
    if (!comecaEm) return erro("comecaEm", "Escolha uma data válida.");
  }
  let venceEm: Date | null = null;
  if (c.validoAte.trim()) {
    venceEm = vencimentoDoDia(c.validoAte.trim());
    if (!venceEm) return erro("validoAte", "Escolha uma data válida.");
  }
  if (comecaEm && venceEm && venceEm.getTime() <= comecaEm.getTime()) {
    return erro("validoAte", "“Válido até” não pode ser antes do “Começa em”.");
  }
  if (publicar && venceEm && venceEm.getTime() <= agora.getTime()) {
    return erro("validoAte", "Essa data já passou. Escolha hoje ou um dia no futuro.");
  }

  const enderecoOuSite = vazioParaNull(c.enderecoOuSite);
  if (enderecoOuSite && enderecoOuSite.length > ENDERECO_MAX) {
    return erro("enderecoOuSite", `O endereço ou site pode ter até ${ENDERECO_MAX} caracteres.`);
  }

  return {
    ok: true,
    dados: { nome, descricao, logoMidiaId, categoriaId, descontoPct, descontoNaoDivulgado, comoUsar, publico, comecaEm, venceEm, enderecoOuSite },
  };
}
