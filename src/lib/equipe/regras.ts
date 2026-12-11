/**
 * Regras da equipe que a tela também usa, sem acesso ao banco (E41).
 */

/** Motivo do redefinir e do desativar: até 500 caracteres. Limite técnico, fora do Parametro (E41, E71). */
export const MOTIVO_EQUIPE_MAXIMO = 500;

/**
 * Nome da pessoa da equipe: até 80 caracteres. Limite técnico, fora do Parametro (E78, E71). Vale no
 * convite, no Editar acesso da Equipe e no Editar perfil.
 */
export const NOME_MAXIMO = 80;

/**
 * Que ações valem para cada situação da pessoa da equipe (E41). Um lugar só para o menu ⋯ da tela
 * e para as funções do servidor, que conferem de novo com a linha travada.
 */
export type SituacaoDaPessoa = "pendente" | "ativa" | "desativada";

export type AcaoDaPessoa =
  | "editar"
  | "nova_senha"
  | "redefinir_duas_etapas"
  | "desativar"
  | "reativar"
  | "reenviar_convite"
  | "cancelar_convite";

const POR_SITUACAO: Record<SituacaoDaPessoa, readonly AcaoDaPessoa[]> = {
  ativa: ["editar", "nova_senha", "redefinir_duas_etapas", "desativar"],
  pendente: ["editar", "reenviar_convite", "cancelar_convite"],
  desativada: ["reativar"],
};

/** As ações da pessoa nesta situação, na ordem do menu. */
export function acoesDaSituacao(situacao: SituacaoDaPessoa): readonly AcaoDaPessoa[] {
  return POR_SITUACAO[situacao];
}
