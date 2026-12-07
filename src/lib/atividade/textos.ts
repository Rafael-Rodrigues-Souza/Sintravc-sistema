import { textoDoHistorico } from "@/lib/agenda/textos-do-historico";

/**
 * Os textos da tela Atividade (E73): o nome de cada área e a frase de cada registro, como
 * “publicou a notícia “Assembleia geral””. O nome de quem fez vem à parte, em negrito.
 * Ação ou alvo desconhecidos ganham um texto genérico, para a tela nunca quebrar.
 */

/** As áreas, na ordem do seletor. */
export const NOME_DA_AREA: Record<string, string> = {
  conteudos: "Conteúdos",
  comunicados: "Comunicados",
  radio: "Rádio Chofer",
  pagina_inicial: "Página inicial",
  beneficios: "Benefícios",
  midia: "Mídia",
  servicos: "Serviços",
  agenda: "Agendamentos",
  equipe: "Equipe",
  acesso: "Acesso ao painel",
  configuracoes: "Configurações",
  atividade: "Atividade",
  visao_geral: "Visão geral",
};

export const nomeDaArea = (area: string) => NOME_DA_AREA[area] ?? area;

/** O objeto da frase pelo tipo do alvo. `null`: a frase não leva o rótulo (ele só repetiria o objeto). */
const OBJETO: Record<string, string | null> = {
  noticia: "a notícia",
  edital: "o edital",
  acordo: "o acordo",
  comunicado: "o comunicado",
  episodio: "o episódio",
  programa: null,
  pagina_inicial: null,
  destaque: "o destaque",
  parceiro: "o parceiro",
  midia: "o arquivo",
  categoria: "a categoria",
  config_site: null,
  servico: "o serviço",
  agendamento: "o atendimento de",
  bloqueio: "o bloqueio",
  pessoa_atendida: "o cadastro de",
  pessoa_equipe: "",
  relatorio: "",
  atividade: null,
};

/** O verbo pela última parte da ação (“noticia.publicar” → “publicar”). */
const VERBO: Record<string, string> = {
  criar: "criou",
  editar: "editou",
  publicar: "publicou",
  publicar_alteracoes: "publicou as alterações de",
  publicar_agendado: "publicou no horário marcado",
  agendamento_falhou: "não conseguiu publicar no horário marcado",
  agendar: "agendou",
  reagendar: "mudou o horário marcado de",
  cancelar_agendamento: "cancelou o horário marcado de",
  arquivar: "arquivou",
  desfazer_arquivamento: "desfez o arquivamento de",
  restaurar: "restaurou",
  restaurar_versao: "restaurou uma versão de",
  excluir: "excluiu",
  ocultar: "ocultou",
  mostrar: "voltou a mostrar",
  fixar: "fixou",
  desafixar: "desafixou",
  descartar_alteracoes: "descartou as alterações de",
  resolver_conflito: "resolveu o conflito de",
  substituir_pdf: "substituiu o PDF de",
  encerrar: "encerrou",
  entrar_no_ar: "pôs no ar",
  sair_do_ar: "tirou do ar",
  duplicar: "duplicou",
  reordenar: "mudou a ordem de",
  mover: "mudou a ordem de",
  marcar_ultimo: "marcou como último programa",
  desmarcar_ultimo: "desmarcou como último programa",
  tirar_do_site: "tirou do site",
  entrar_no_site: "pôs no site",
  vencer: "encerrou a validade de",
  enviar: "enviou",
  remover: "removeu",
  exportar: "exportou",
};

/** Frases inteiras, quando o verbo da última parte não serve. `sem rótulo`: a frase já diz tudo. */
const FRASE: Record<string, { texto: string; semRotulo?: boolean }> = {
  "acesso.entrar": { texto: "entrou no painel", semRotulo: true },
  "acesso.bloquear": { texto: "bloqueou por tentativas erradas o acesso de" },
  "acesso.desbloquear": { texto: "desbloqueou o acesso de" },
  "acesso.pedir_nova_senha": { texto: "pediu uma nova senha para" },
  "acesso.trocar_senha": { texto: "trocou a senha de" },
  "acesso.ativar_duas_etapas": { texto: "ativou as duas etapas de" },
  "convite.enviar": { texto: "convidou" },
  "convite.reenviar": { texto: "reenviou o convite de" },
  "convite.cancelar": { texto: "cancelou o convite de" },
  "convite.aceitar": { texto: "aceitou o convite e entrou na equipe", semRotulo: true },
  "equipe.editar": { texto: "alterou o acesso de" },
  "equipe.desativar": { texto: "desativou o acesso de" },
  "equipe.reativar": { texto: "reativou o acesso de" },
  "equipe.redefinir_duas_etapas": { texto: "redefiniu as duas etapas de" },
  "agendamento.criar": { texto: "marcou o atendimento de" },
  "agendamento.cancelar": { texto: "cancelou o atendimento de" },
  "agendamento.remarcar": { texto: "remarcou o atendimento de" },
  "agendamento.presenca": { texto: "registrou a presença de" },
  "agendamento.corrigir_presenca": { texto: "corrigiu a presença de" },
  "agendamento.pendente": { texto: "deixou pendente de registro o atendimento de" },
  "suspensao.criar": { texto: "suspendeu por faltas" },
  "suspensao.encerrar": { texto: "encerrou a suspensão por faltas de" },
  "pessoa_atendida.criar": { texto: "cadastrou" },
  "pessoa_atendida.editar": { texto: "editou o cadastro de" },
  "config_site.editar": { texto: "alterou os dados do site", semRotulo: true },
  "radio.programa_editar": { texto: "alterou o programa ao vivo", semRotulo: true },
  "pagina_inicial.publicar": { texto: "publicou a página inicial", semRotulo: true },
  "atividade.exportar": { texto: "exportou a Atividade", semRotulo: true },
};

/** As ações com frase própria ou com verbo conhecido (o teste confere todas as gravadas no código). */
export const temFrase = (acao: string) => acao in FRASE || ultimaParte(acao) in VERBO;

const ultimaParte = (acao: string) => acao.slice(acao.lastIndexOf(".") + 1);

/** “de” + “o atendimento” vira “do atendimento”. */
function juntar(verbo: string, objeto: string) {
  if (!objeto) return verbo;
  const m = /^(.*) de$/.exec(verbo);
  const artigo = /^(o|a|os|as) /.exec(objeto)?.[1];
  return m && artigo ? `${m[1]} d${objeto}` : `${verbo} ${objeto}`;
}

export type RegistroParaFrase = { acao: string; alvoTipo: string; alvoRotulo: string };

/** A frase depois do nome de quem fez: “publicou a notícia “Assembleia geral””. */
export function fraseDoRegistro({ acao, alvoTipo, alvoRotulo }: RegistroParaFrase): string {
  const propria = FRASE[acao];
  if (propria?.semRotulo) return propria.texto;
  const objeto = OBJETO[alvoTipo];
  const rotulo = `“${alvoRotulo}”`;
  if (propria) return `${propria.texto} ${rotulo}`;
  const verbo = VERBO[ultimaParte(acao)];
  if (!verbo) return `fez “${acao}” em ${rotulo}`;
  if (objeto === null) return juntar(verbo, OBJETO_SEM_ROTULO[alvoTipo] ?? "");
  return `${juntar(verbo, objeto ?? "")} ${rotulo}`;
}

/** O objeto pelo começo da ação, para o seletor (“documento.publicar” vale para edital e acordo). */
const OBJETO_DA_ACAO: Record<string, string> = { documento: "o documento", radio: "o programa ao vivo" };

/** O nome da ação no seletor: “Publicou a notícia”, “Marcou o atendimento”, “Entrou no painel”. */
export function nomeDaAcao(acao: string): string {
  const prefixo = acao.slice(0, acao.indexOf("."));
  const propria = FRASE[acao]?.texto;
  const verbo = VERBO[ultimaParte(acao)];
  const texto = propria ?? (verbo ? juntar(verbo, OBJETO_DA_ACAO[prefixo] ?? OBJETO[prefixo] ?? OBJETO_SEM_ROTULO[prefixo] ?? "") : null);
  if (!texto) return acao;
  const limpo = texto.replace(/ (de|para)$/, "");
  return limpo.charAt(0).toUpperCase() + limpo.slice(1);
}

/** O nome do objeto sem rótulo, para o verbo genérico (“publicou o programa ao vivo”). */
const OBJETO_SEM_ROTULO: Record<string, string> = {
  programa: "o programa ao vivo",
  pagina_inicial: "a página inicial",
  config_site: "os dados do site",
  atividade: "a Atividade",
};

/** A linha de baixo do registro: a área e o resumo do atendimento (do histórico, E68). O motivo vem à parte. */
export function linhaDoRegistro({ acao, area, detalhe }: { acao: string; area: string; detalhe: Record<string, unknown> }): string {
  const doAtendimento = acao.startsWith("agendamento.") ? textoDoHistorico(acao, detalhe).linha : null;
  return [nomeDaArea(area), doAtendimento].filter(Boolean).join(" · ");
}

/** As chaves do detalhe que não interessam a quem lê (marcadores internos). */
const CHAVES_ESCONDIDAS = new Set(["sessao"]);

/** O detalhe em pares rótulo-valor, na ordem gravada: “pessoa_atendida” → “Pessoa atendida”. */
export function paresDoDetalhe(detalhe: Record<string, unknown>): { rotulo: string; valor: string }[] {
  return Object.entries(detalhe)
    .filter(([chave, valor]) => !CHAVES_ESCONDIDAS.has(chave) && valor !== null && valor !== undefined && valor !== "")
    .map(([chave, valor]) => ({ rotulo: rotuloDaChave(chave), valor: valorEmTexto(valor) }));
}

/** Os acentos das palavras que aparecem nas chaves (as chaves são gravadas sem acento). */
const ACENTOS: Record<string, string> = {
  excecao: "exceção",
  servico: "serviço",
  servicos: "serviços",
  situacao: "situação",
  suspensao: "suspensão",
  inicio: "início",
  titulo: "título",
  versao: "versão",
  numero: "número",
  descricao: "descrição",
  conteudo: "conteúdo",
  midia: "mídia",
  secoes: "seções",
  ate: "até",
};

const rotuloDaChave = (chave: string) => {
  const texto = chave
    .split("_")
    .map((palavra) => ACENTOS[palavra] ?? palavra)
    .join(" ");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};

function valorEmTexto(valor: unknown): string {
  if (typeof valor === "boolean") return valor ? "Sim" : "Não";
  if (typeof valor === "string" || typeof valor === "number") return String(valor);
  // Listas de nomes (serviços, campos) ficam legíveis; o resto, em JSON.
  if (Array.isArray(valor) && valor.every((v) => typeof v === "string" || typeof v === "number")) return valor.join(", ");
  if (Array.isArray(valor) && valor.every((v) => v && typeof v === "object" && "nome" in v)) return valor.map((v) => String((v as { nome: unknown }).nome)).join(", ");
  return JSON.stringify(valor);
}
