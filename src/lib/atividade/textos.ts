import { textoDoHistorico } from "@/lib/agenda/textos-do-historico";

import { objetoDoAlvo } from "./alvos";
import { dadosDaArea } from "./areas";

/**
 * Os textos da tela Atividade (E73): a frase de cada registro, como
 * “publicou a notícia “Assembleia geral””. O nome de quem fez vem à parte, em negrito.
 * Ação ou alvo desconhecidos ganham um texto genérico, para a tela nunca quebrar.
 */

/** O nome da área, o mesmo do menu (“Equipe e perfis”, “Agendamentos”). */
export const nomeDaArea = (area: string) => dadosDaArea(area).rotulo;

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
  "acesso.trocar_aparelho": { texto: "trocou o aparelho das duas etapas de" },
  "acesso.ativar_duas_etapas": { texto: "ativou as duas etapas de" },
  "convite.enviar": { texto: "convidou" },
  "convite.reenviar": { texto: "reenviou o convite de" },
  "convite.cancelar": { texto: "cancelou o convite de" },
  "convite.aceitar": { texto: "aceitou o convite e entrou na equipe", semRotulo: true },
  "equipe.editar": { texto: "alterou o acesso de" },
  "equipe.desativar": { texto: "desativou o acesso de" },
  "equipe.reativar": { texto: "reativou o acesso de" },
  "equipe.redefinir_duas_etapas": { texto: "redefiniu as duas etapas de" },
  "perfil.editar_nome": { texto: "mudou o próprio nome para" },
  "perfil.trocar_foto": { texto: "trocou a própria foto de perfil", semRotulo: true },
  "perfil.remover_foto": { texto: "removeu a própria foto de perfil", semRotulo: true },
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
  "redirecionamento.importar": { texto: "importou os redirecionamentos das URLs antigas", semRotulo: true },
  "sistema.limpeza": { texto: "apagou os dados que passaram do prazo de guarda", semRotulo: true },
};

const ultimaParte = (acao: string) => acao.slice(acao.lastIndexOf(".") + 1);

/** As ações com frase própria ou com verbo conhecido (o teste confere todas as gravadas no código). */
export const temFrase = (acao: string) => acao in FRASE || ultimaParte(acao) in VERBO;

/** “de” + “o atendimento” vira “do atendimento”. */
function juntar(verbo: string, objeto: string | undefined) {
  if (!objeto) return verbo;
  const verboTerminaEmDe = /^(.*) de$/.exec(verbo);
  const artigo = /^(o|a|os|as) /.exec(objeto)?.[1];
  return verboTerminaEmDe && artigo ? `${verboTerminaEmDe[1]} d${objeto}` : `${verbo} ${objeto}`;
}

export type RegistroParaFrase = { acao: string; alvoTipo: string; alvoRotulo: string };

/** A frase depois do nome de quem fez: “publicou a notícia “Assembleia geral””. */
export function fraseDoRegistro({ acao, alvoTipo, alvoRotulo }: RegistroParaFrase): string {
  const propria = FRASE[acao];
  if (propria?.semRotulo) return propria.texto;
  const rotulo = `“${alvoRotulo}”`;
  if (propria) return `${propria.texto} ${rotulo}`;
  const verbo = VERBO[ultimaParte(acao)];
  if (!verbo) return `fez “${acao}” em ${rotulo}`;
  const objeto = objetoDoAlvo(alvoTipo);
  if (objeto && "semRotulo" in objeto) return juntar(verbo, objeto.semRotulo);
  return `${juntar(verbo, objeto?.comRotulo)} ${rotulo}`;
}

/** O nome da ação no seletor: “Publicou a notícia”, “Marcou o atendimento”, “Entrou no painel”. */
export function nomeDaAcao(acao: string): string {
  const objeto = objetoDoAlvo(acao.slice(0, acao.indexOf(".")));
  const verbo = VERBO[ultimaParte(acao)];
  const texto = FRASE[acao]?.texto ?? (verbo ? juntar(verbo, objeto && ("semRotulo" in objeto ? objeto.semRotulo : objeto.comRotulo)) : null);
  if (!texto) return acao;
  const semPreposicaoNoFim = texto.replace(/ (de|para)$/, "");
  return semPreposicaoNoFim.charAt(0).toUpperCase() + semPreposicaoNoFim.slice(1);
}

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
  notificacoes: "notificações",
  verificacoes: "verificações",
  sessoes: "sessões",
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
