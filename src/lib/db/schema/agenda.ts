import { sql } from "drizzle-orm";
import { type AnyPgColumn, boolean, check, date, index, pgEnum, pgTable, primaryKey, text, time, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { dataHora, datas, idUuid } from "./comum";
import { pessoaEquipe } from "./equipe";
import { servico } from "./servico";

/**
 * Quem é atendido (PessoaAtendida, E67). Cadastro local enquanto a API do sindicato (D1) não existe.
 * - **Sem CPF** e sem a situação da filiação (dado sensível): a recepção confere na hora.
 * - Titular: nome, celular e empresa (conferidos no servidor); matrícula opcional e única entre os titulares.
 * - Dependente: `titular_id` + `parentesco`; não tem dependente (conferido no servidor).
 * - `nome_busca`: o nome sem acento e em minúsculas, gravado pelo servidor, para a busca.
 * - `celular`: só os dígitos (10 ou 11).
 * - `associado_id`: ligação com o Associado da API, na Fase 2 (ainda sem tabela, por isso sem FK).
 */
export const pessoaAtendida = pgTable(
  "pessoa_atendida",
  {
    id: idUuid(),
    nome: text().notNull(),
    nomeBusca: text().notNull(),
    celular: text(),
    empresa: text(),
    matricula: text(),
    titularId: uuid().references((): AnyPgColumn => pessoaAtendida.id, { onDelete: "restrict" }),
    parentesco: text(),
    associadoId: uuid(),
    criadoPor: uuid()
      .notNull()
      .references(() => pessoaEquipe.id),
    atualizadoPor: uuid()
      .notNull()
      .references(() => pessoaEquipe.id),
    ...datas,
  },
  (t) => [
    index().on(t.titularId),
    index().on(t.celular),
    uniqueIndex("pessoa_atendida_matricula_do_titular").on(t.matricula).where(sql`${t.titularId} IS NULL AND ${t.matricula} IS NOT NULL`),
    check("pessoa_atendida_nome_ate_120", sql`char_length(btrim(${t.nome})) BETWEEN 1 AND 120`),
    check("pessoa_atendida_celular_digitos", sql`${t.celular} IS NULL OR ${t.celular} ~ '^[0-9]{10,11}$'`),
    check("pessoa_atendida_empresa_ate_120", sql`${t.empresa} IS NULL OR char_length(${t.empresa}) <= 120`),
    check("pessoa_atendida_matricula_ate_30", sql`${t.matricula} IS NULL OR char_length(${t.matricula}) <= 30`),
    check("pessoa_atendida_parentesco_ate_40", sql`${t.parentesco} IS NULL OR char_length(${t.parentesco}) <= 40`),
    check("pessoa_atendida_titular_e_parentesco_juntos", sql`(${t.titularId} IS NULL) = (${t.parentesco} IS NULL)`),
    check("pessoa_atendida_titular_com_celular", sql`${t.titularId} IS NOT NULL OR ${t.celular} IS NOT NULL`),
    check("pessoa_atendida_nao_e_titular_de_si", sql`${t.titularId} IS NULL OR ${t.titularId} <> ${t.id}`),
  ],
);

export const estadoAgendamento = pgEnum("estado_agendamento", ["confirmado", "concluido", "faltou", "cancelado", "pendente_registro"]);
export const origemAgendamento = pgEnum("origem_agendamento", ["site", "balcao", "telefone"]);
/** Quem cancelou (E68): a equipe, um bloqueio de horário, o sistema ou, na Fase 2, o associado. */
export const canceladoPorTipo = pgEnum("cancelado_por_tipo", ["equipe", "bloqueio", "sistema", "associado"]);

/**
 * Bloqueio de horário (RN35, E68): período em dias da Bahia, dia inteiro ou uma faixa de horas, em um ou mais
 * serviços. Ao bloquear, os confirmados que ainda não começaram são cancelados na mesma transação.
 * “Remover” só o que ainda não terminou (`removido_em`); os cancelados não voltam.
 */
export const bloqueio = pgTable(
  "bloqueio",
  {
    id: idUuid(),
    de: date({ mode: "string" }).notNull(),
    ate: date({ mode: "string" }).notNull(),
    diaInteiro: boolean().notNull(),
    faixaInicio: time(),
    faixaFim: time(),
    motivo: text().notNull(),
    criadoPor: uuid()
      .notNull()
      .references(() => pessoaEquipe.id),
    removidoEm: dataHora(),
    removidoPor: uuid().references(() => pessoaEquipe.id),
    ...datas,
  },
  (t) => [
    index().on(t.de, t.ate),
    check("bloqueio_ate_depois_de_de", sql`${t.ate} >= ${t.de}`),
    check(
      "bloqueio_faixa",
      sql`(${t.diaInteiro} AND ${t.faixaInicio} IS NULL AND ${t.faixaFim} IS NULL) OR (NOT ${t.diaInteiro} AND ${t.faixaInicio} IS NOT NULL AND ${t.faixaFim} IS NOT NULL AND ${t.faixaFim} > ${t.faixaInicio})`,
    ),
    check("bloqueio_motivo_ate_500", sql`char_length(btrim(${t.motivo})) BETWEEN 1 AND 500`),
    check("bloqueio_removido_junto", sql`(${t.removidoEm} IS NULL) = (${t.removidoPor} IS NULL)`),
  ],
);

export const bloqueioServico = pgTable(
  "bloqueio_servico",
  {
    bloqueioId: uuid()
      .notNull()
      .references(() => bloqueio.id, { onDelete: "cascade" }),
    servicoId: uuid()
      .notNull()
      .references(() => servico.id, { onDelete: "restrict" }),
  },
  (t) => [primaryKey({ columns: [t.bloqueioId, t.servicoId] }), index().on(t.servicoId)],
);

/**
 * Agendamento (spec §2.4, E67). Na Fase 1, só a equipe marca (balcão ou telefone) para uma pessoa atendida.
 * Capacidade, 1 ativo por serviço e limite mensal são conferidos na mesma transação, com lock por
 * (pessoa atendida, serviço) e depois por (serviço, início) (RNF05, `agendar()`).
 * Cancelamento, presença e bloqueio (E68): `cancelado_por_tipo` e o motivo andam juntos com o estado cancelado;
 * `mensagem_pessoa` é a mensagem pronta que a recepção manda por telefone ou WhatsApp.
 */
export const agendamento = pgTable(
  "agendamento",
  {
    id: idUuid(),
    servicoId: uuid()
      .notNull()
      .references(() => servico.id, { onDelete: "restrict" }),
    pessoaAtendidaId: uuid()
      .notNull()
      .references(() => pessoaAtendida.id, { onDelete: "restrict" }),
    inicio: dataHora().notNull(),
    fim: dataHora().notNull(),
    estado: estadoAgendamento().notNull().default("confirmado"),
    origem: origemAgendamento().notNull(),
    criadoPor: uuid().references(() => pessoaEquipe.id),
    excecaoLimite: boolean().notNull().default(false),
    motivoExcecao: text(),
    canceladoPorTipo: canceladoPorTipo(),
    canceladoPor: uuid().references(() => pessoaEquipe.id),
    canceladoEm: dataHora(),
    motivoCancelamento: text(),
    mensagemPessoa: text(),
    presencaPor: uuid().references(() => pessoaEquipe.id),
    presencaEm: dataHora(),
    bloqueioId: uuid().references(() => bloqueio.id, { onDelete: "set null" }),
    ...datas,
  },
  (t) => [
    index().on(t.servicoId, t.inicio),
    index().on(t.estado, t.fim),
    index().on(t.pessoaAtendidaId, t.servicoId, t.estado),
    index().on(t.inicio),
    check("agendamento_fim_depois_do_inicio", sql`${t.fim} > ${t.inicio}`),
    check(
      "agendamento_excecao_com_motivo",
      sql`(${t.excecaoLimite} AND char_length(btrim(coalesce(${t.motivoExcecao}, ''))) BETWEEN 1 AND 500) OR (NOT ${t.excecaoLimite} AND ${t.motivoExcecao} IS NULL)`,
    ),
    check(
      "agendamento_cancelado_com_tipo_e_motivo",
      sql`(${t.estado} = 'cancelado') = (${t.canceladoPorTipo} IS NOT NULL AND ${t.canceladoEm} IS NOT NULL AND char_length(btrim(coalesce(${t.motivoCancelamento}, ''))) BETWEEN 1 AND 500)`,
    ),
    check("agendamento_mensagem_ate_1000", sql`${t.mensagemPessoa} IS NULL OR char_length(${t.mensagemPessoa}) <= 1000`),
    check("agendamento_presenca_junta", sql`(${t.presencaEm} IS NULL) = (${t.presencaPor} IS NULL)`),
  ],
);

/** Cada remarcação de um agendamento (RN26, RN28, E68): de qual horário para qual, por quem e o motivo. */
export const remarcacao = pgTable(
  "remarcacao",
  {
    id: idUuid(),
    agendamentoId: uuid()
      .notNull()
      .references(() => agendamento.id, { onDelete: "cascade" }),
    inicioAnterior: dataHora().notNull(),
    inicioNovo: dataHora().notNull(),
    porTipo: canceladoPorTipo().notNull(),
    porId: uuid().references(() => pessoaEquipe.id),
    motivo: text().notNull(),
    criadoEm: dataHora().notNull().defaultNow(),
  },
  (t) => [index().on(t.agendamentoId), check("remarcacao_motivo_ate_500", sql`char_length(btrim(${t.motivo})) BETWEEN 1 AND 500`)],
);

/**
 * Suspensão por faltas (RN31, E29, E68), por pessoa atendida. Vale enquanto `fim` não passou e não foi
 * encerrada antes (`encerrada_em`, ao corrigir a falta e as faltas do mês ficarem abaixo do limite).
 */
export const suspensao = pgTable(
  "suspensao",
  {
    id: idUuid(),
    pessoaAtendidaId: uuid()
      .notNull()
      .references(() => pessoaAtendida.id, { onDelete: "cascade" }),
    inicio: dataHora().notNull(),
    fim: dataHora().notNull(),
    faltaAgendamentoId: uuid()
      .notNull()
      .references(() => agendamento.id, { onDelete: "cascade" }),
    encerradaEm: dataHora(),
    encerradaPor: uuid().references(() => pessoaEquipe.id),
    motivoEncerramento: text(),
    criadoEm: dataHora().notNull().defaultNow(),
  },
  (t) => [index().on(t.pessoaAtendidaId, t.fim), check("suspensao_fim_depois_do_inicio", sql`${t.fim} > ${t.inicio}`)],
);
