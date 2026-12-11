/**
 * Matriz de permissões do spec §4, linha a linha. É a única fonte de permissão do sistema
 * (RNF01; spec §11 T2): as server actions, as rotas e o menu passam por pode().
 *
 * Regra geral: o que não está aqui é negado. As linhas ◐ ("só o autor", "só os seus")
 * precisam dos dados do recurso; sem eles, a resposta é não.
 */

/**
 * Um perfil por pessoa (E09). ADM é o Administrador geral, com tudo; ADM_COM e ADM_ATD administram
 * só a Comunicação ou só o Atendimento (E65).
 */
export type Perfil = "ADM" | "ADM_COM" | "ADM_ATD" | "COM" | "ATD";

/** Todos os perfis, na ordem das telas (convite, Equipe). */
export const PERFIS = ["ADM", "ADM_COM", "ADM_ATD", "COM", "ATD"] as const satisfies readonly Perfil[];

/** Quem pede: pessoa da equipe (com o perfil da sessão), associado logado ou visitante. */
export type Quem =
  | { tipo: "equipe"; id: string; perfil: Perfil }
  | { tipo: "associado"; id: string }
  | { tipo: "visitante" };

/** Uma pessoa da equipe logada no painel. */
export type QuemDaEquipe = Extract<Quem, { tipo: "equipe" }>;

/** Os responsáveis por um serviço (ResponsavelServico, RN19). */
export type DoServico = { responsaveisIds: readonly string[] };

/** Cada recurso, com os dados de que as linhas condicionais precisam. */
export type Recurso =
  | { tipo: "site_publico" }
  | { tipo: "noticia"; autorId?: string; jaPublicado?: boolean }
  | { tipo: "documento"; jaPublicado?: boolean }
  | { tipo: "comunicado"; criadoPorId?: string; jaPublicado?: boolean }
  | { tipo: "radio" }
  | { tipo: "pagina_inicial" }
  | { tipo: "midia"; emUso?: boolean }
  | { tipo: "beneficio" }
  | { tipo: "categoria" }
  | { tipo: "config_site" }
  | { tipo: "equipe" }
  /** A própria pessoa da equipe: foto e nome (E78). Sem `pessoaId`, ninguém. */
  | { tipo: "perfil_proprio"; pessoaId?: string }
  | { tipo: "atividade" }
  | { tipo: "visao_geral" }
  | { tipo: "notificacao_painel" }
  | ({ tipo: "servico" } & DoServico)
  | { tipo: "agenda"; servico?: DoServico }
  | { tipo: "pessoa_atendida" }
  | { tipo: "historico_associado"; servico?: DoServico }
  | { tipo: "relatorio"; servicos?: readonly DoServico[] }
  | { tipo: "area_associado"; associadoId?: string }
  | { tipo: "filiacao" };

export type TipoRecurso = Recurso["tipo"];
export type RecursoDo<T extends TipoRecurso> = Extract<Recurso, { tipo: T }>;

export type Regra<T extends TipoRecurso> = (quem: Quem, recurso: RecursoDo<T>) => boolean;

// --- Peças das regras -------------------------------------------------------

const perfis =
  (...aceitos: Perfil[]) =>
  (quem: Quem) =>
    quem.tipo === "equipe" && aceitos.includes(quem.perfil);

const SO_ADM = perfis("ADM");
/** O Administrador geral e o ADM Comunicação (E65). */
const ADMS_DA_COMUNICACAO = perfis("ADM", "ADM_COM");
/** Quem publica conteúdo: os ADMs da Comunicação e a Comunicação. */
const COMUNICACAO = perfis("ADM", "ADM_COM", "COM");
/** O Administrador geral e o ADM Atendimento (E65). */
const ADMS_DO_ATENDIMENTO = perfis("ADM", "ADM_ATD");
/** Quem entra nas áreas de atendimento: os ADMs do Atendimento e o Atendimento. */
const ATENDIMENTO = perfis("ADM", "ADM_ATD", "ATD");
const DA_EQUIPE = perfis("ADM", "ADM_COM", "ADM_ATD", "COM", "ATD");
/** A própria pessoa da equipe: sem saber de quem é (`pessoaId`), ninguém (E78). */
const DA_PROPRIA_PESSOA = (quem: Quem, pessoaId: string | undefined) =>
  DA_EQUIPE(quem) && quem.tipo === "equipe" && pessoaId !== undefined && quem.id === pessoaId;

const ehResponsavel = (quem: Quem, servico: DoServico | undefined) =>
  quem.tipo === "equipe" && servico !== undefined && servico.responsaveisIds.includes(quem.id);

const atdResponsavel = (quem: Quem, servico: DoServico | undefined) => perfis("ATD")(quem) && ehResponsavel(quem, servico);

/** ◐ "só os seus": o ADM e o ADM Atendimento sempre; o ATD só nos serviços de que é responsável. */
const admOuAtdResponsavel = (quem: Quem, servico: DoServico | undefined) =>
  ADMS_DO_ATENDIMENTO(quem) || atdResponsavel(quem, servico);

/**
 * ◐ Excluir de vez: só o que nunca foi ao ar; o ADM e o ADM Comunicação de qualquer autor, a COM só
 * o seu (RN54, E07, E65).
 */
const excluiRascunho = (quem: Quem, autorId: string | undefined, jaPublicado: boolean | undefined) => {
  if (jaPublicado !== false || autorId === undefined) return false;
  if (ADMS_DA_COMUNICACAO(quem)) return true;
  return perfis("COM")(quem) && quem.tipo === "equipe" && quem.id === autorId;
};

// --- A matriz -----------------------------------------------------------------

export const matriz = {
  site_publico: {
    ver: () => true,
  },

  noticia: {
    // "de qualquer autor"
    ver: COMUNICACAO,
    criar: COMUNICACAO,
    editar: COMUNICACAO,
    publicar: COMUNICACAO,
    agendar: COMUNICACAO,
    ocultar: COMUNICACAO,
    arquivar: COMUNICACAO,
    restaurar: COMUNICACAO,
    fixar: COMUNICACAO,
    ver_versoes: COMUNICACAO,
    restaurar_versao: COMUNICACAO,
    // Só rascunho nunca publicado (RN54). ADM e ADM Comunicação: de qualquer autor. COM: ◐ só o autor.
    excluir: (quem, noticia) => excluiRascunho(quem, noticia.autorId, noticia.jaPublicado),
  },

  // Edital, acordo e convenção: só os ADMs da Comunicação alteram; a COM vê e baixa (RN07, RN08, E46, E65).
  documento: {
    criar: ADMS_DA_COMUNICACAO,
    editar: ADMS_DA_COMUNICACAO,
    publicar: ADMS_DA_COMUNICACAO,
    agendar: ADMS_DA_COMUNICACAO,
    substituir: ADMS_DA_COMUNICACAO,
    ocultar: ADMS_DA_COMUNICACAO,
    arquivar: ADMS_DA_COMUNICACAO,
    restaurar: ADMS_DA_COMUNICACAO,
    ver_versoes: ADMS_DA_COMUNICACAO,
    restaurar_versao: ADMS_DA_COMUNICACAO,
    // Só rascunho nunca publicado (RN54, E07).
    excluir: (quem, documento) => documento.jaPublicado === false && ADMS_DA_COMUNICACAO(quem),
    ver: COMUNICACAO,
    baixar: COMUNICACAO,
  },

  comunicado: {
    ver: COMUNICACAO,
    gerenciar: COMUNICACAO,
    // Só rascunho nunca publicado, pelos ADMs da Comunicação ou por quem criou (E07, como na notícia).
    excluir: (quem, comunicado) => excluiRascunho(quem, comunicado.criadoPorId, comunicado.jaPublicado),
  },
  radio: { ver: COMUNICACAO, gerenciar: COMUNICACAO },
  pagina_inicial: { ver: COMUNICACAO, gerenciar: COMUNICACAO },

  midia: {
    ver: COMUNICACAO,
    enviar: COMUNICACAO,
    editar_alt: COMUNICACAO,
    // Só mídia sem uso (RN16).
    excluir: (quem, midia) => midia.emUso === false && COMUNICACAO(quem),
  },

  beneficio: { ver: ADMS_DA_COMUNICACAO, gerenciar: ADMS_DA_COMUNICACAO },
  categoria: { ver: ADMS_DA_COMUNICACAO, gerenciar: ADMS_DA_COMUNICACAO },
  config_site: { ver: ADMS_DA_COMUNICACAO, gerenciar: ADMS_DA_COMUNICACAO },

  equipe: {
    ver: SO_ADM,
    convidar: SO_ADM,
    editar: SO_ADM,
    nova_senha: SO_ADM,
    redefinir_duas_etapas: SO_ADM,
    desativar: SO_ADM,
    reativar: SO_ADM,
  },

  // ◐ Cada pessoa da equipe vê e muda só a própria foto e o próprio nome (E78). O ADM muda o nome dos outros em Equipe.
  perfil_proprio: {
    ver: (quem, perfil) => DA_PROPRIA_PESSOA(quem, perfil.pessoaId),
    editar: (quem, perfil) => DA_PROPRIA_PESSOA(quem, perfil.pessoaId),
  },

  // O ADM Comunicação só vê (E65), e só as áreas que ele vê no painel; todas as áreas, só o ADM geral (E73).
  atividade: { ver: ADMS_DA_COMUNICACAO, ver_todas_as_areas: SO_ADM, exportar: SO_ADM },

  visao_geral: { ver: COMUNICACAO },
  // ATD e ADM Atendimento: ◐ só notificações.
  notificacao_painel: { ver: DA_EQUIPE },

  servico: {
    // A área Serviços: o ATD entra para ver os seus; o ADM Atendimento vê todos.
    ver: ATENDIMENTO,
    criar: SO_ADM,
    alterar_cadastro: SO_ADM, // nome, ícone, limite e responsáveis
    abrir_no_site: SO_ADM,
    // Duração, horários e local. O ADM Atendimento não edita serviços (E65).
    alterar_funcionamento: (quem, servico) => SO_ADM(quem) || atdResponsavel(quem, servico),
    bloquear_horario: (quem, servico) => admOuAtdResponsavel(quem, servico),
  },

  agenda: {
    // Grade e nomes: o ATD vê todos os serviços.
    ver: ATENDIMENTO,
    abrir_detalhe: (quem, agenda) => admOuAtdResponsavel(quem, agenda.servico),
    registrar_presenca: (quem, agenda) => admOuAtdResponsavel(quem, agenda.servico),
    // Trocar Concluído por Faltou ou o contrário, com motivo: quem registra também corrige (E68).
    corrigir_presenca: (quem, agenda) => admOuAtdResponsavel(quem, agenda.servico),
    cancelar: (quem, agenda) => admOuAtdResponsavel(quem, agenda.servico),
    remarcar: (quem, agenda) => admOuAtdResponsavel(quem, agenda.servico),
    agendar_balcao: (quem, agenda) => admOuAtdResponsavel(quem, agenda.servico),
    conceder_excecao: (quem, agenda) => admOuAtdResponsavel(quem, agenda.servico),
    // Marcar para quem está suspenso por faltas, com motivo: só os administradores do atendimento (E68).
    excecao_suspensao: ADMS_DO_ATENDIMENTO,
    // O resumo diário das presenças pendentes (RN30, E65, E68): os administradores do atendimento.
    receber_resumo_pendentes: ADMS_DO_ATENDIMENTO,
  },

  // Cadastro local de quem é atendido (E67): toda a equipe do atendimento busca, cadastra e edita.
  pessoa_atendida: { ver: ATENDIMENTO, cadastrar: ATENDIMENTO, editar: ATENDIMENTO },

  historico_associado: {
    ver: (quem, historico) => admOuAtdResponsavel(quem, historico.servico),
  },

  relatorio: {
    // A área Relatórios: o ATD entra e vê só os seus; o ADM Atendimento, todos.
    abrir: ATENDIMENTO,
    ver: (quem, relatorio) => ADMS_DO_ATENDIMENTO(quem) || todosDoAtd(quem, relatorio.servicos),
    exportar: (quem, relatorio) => ADMS_DO_ATENDIMENTO(quem) || todosDoAtd(quem, relatorio.servicos),
  },

  area_associado: {
    ver: (quem, area) => quem.tipo === "associado" && quem.id === area.associadoId,
    alterar: (quem, area) => quem.tipo === "associado" && quem.id === area.associadoId,
    agendar: (quem, area) => quem.tipo === "associado" && quem.id === area.associadoId,
  },

  filiacao: {
    filiar_se: (quem) => quem.tipo === "visitante",
  },
} satisfies { [T in TipoRecurso]: Record<string, Regra<T>> };

function todosDoAtd(quem: Quem, servicos: readonly DoServico[] | undefined) {
  return (
    perfis("ATD")(quem) &&
    servicos !== undefined &&
    servicos.length > 0 &&
    servicos.every((servico) => ehResponsavel(quem, servico))
  );
}
