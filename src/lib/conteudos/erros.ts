export type CodigoErroConteudo = "nao_encontrada" | "invalido";

/** Erro esperado de Conteúdos. A mensagem vai direto para a tela, em linguagem simples. */
export class ErroConteudo extends Error {
  constructor(
    readonly codigo: CodigoErroConteudo,
    mensagem: string,
    /** Com "invalido": o campo do formulário onde mostrar a mensagem. */
    readonly campo?: string,
    /** Só para o servidor, nunca vai à tela: o arquivo existe, mas quem salva não o vê na Mídia (E96). */
    readonly motivo?: "midia_escondida",
  ) {
    super(mensagem);
    this.name = "ErroConteudo";
  }
}

/** Na hora marcada, quem agendou está desativado ou mudou de perfil (E95). Tentar de novo não resolve. */
export class ErroQuemAgendouNaoPublica extends Error {
  constructor() {
    super("Quem agendou não pode mais publicar");
    this.name = "ErroQuemAgendouNaoPublica";
  }
}

/** A notícia arquivada não se edita (RN10, E45): primeiro, restaurar como rascunho. */
export const noticiaArquivada = () =>
  new ErroConteudo("invalido", "Esta notícia está arquivada. Restaure como rascunho para editar.");

export const noticiaNaoEncontrada = () =>
  new ErroConteudo("nao_encontrada", "Esta notícia não existe mais. Volte para Conteúdos e atualize a lista.");
