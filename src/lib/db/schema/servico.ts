import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, primaryKey, smallint, text, time, uuid } from "drizzle-orm/pg-core";

import { datas, idUuid } from "./comum";
import { pessoaEquipe } from "./equipe";

/**
 * Serviço do sindicato (spec §2.4, RF61, RF62, E66). Entra na Fase 1 sem agendamento: alimenta a
 * página Sindicato › Benefícios e a Chamada da Home.
 * - Só o ADM cria e altera nome, descrição, ícone, capacidade, limite, indisponível, responsáveis e
 *   “Aparece no site”; o ATD responsável altera duração, horários e local (RN19, RN37). Quem confere
 *   é o servidor, campo a campo (`salvarServico`).
 * - `aberto_no_site` é o “Aparece no site” (RN22). Não se exclui: desligado, fica só para a equipe.
 * - `indisponivel`: aparece no site com o selo “Indisponível” (Marcação de exames, RN22).
 * - `icone`: nome do lucide, de uma lista fechada no código (`ICONES_DE_SERVICO`).
 * - `limite_mensal` vazio = sem limite (RN26). Capacidade = atendimentos por horário (RN36).
 */
export const servico = pgTable(
  "servico",
  {
    id: idUuid(),
    nome: text().notNull(),
    descricao: text(),
    icone: text().notNull(),
    duracaoMin: integer().notNull(),
    capacidade: integer().notNull().default(1),
    limiteMensal: integer(),
    local: text(),
    abertoNoSite: boolean().notNull().default(false),
    indisponivel: boolean().notNull().default(false),
    criadoPor: uuid()
      .notNull()
      .references(() => pessoaEquipe.id),
    atualizadoPor: uuid()
      .notNull()
      .references(() => pessoaEquipe.id),
    ...datas,
  },
  (t) => [
    index().on(t.abertoNoSite),
    check("servico_nome_ate_80", sql`char_length(btrim(${t.nome})) BETWEEN 1 AND 80`),
    check("servico_descricao_ate_500", sql`${t.descricao} IS NULL OR char_length(${t.descricao}) <= 500`),
    check("servico_local_ate_120", sql`${t.local} IS NULL OR char_length(${t.local}) <= 120`),
    check("servico_duracao_5_a_480", sql`${t.duracaoMin} BETWEEN 5 AND 480`),
    check("servico_capacidade_1_a_50", sql`${t.capacidade} BETWEEN 1 AND 50`),
    check("servico_limite_1_a_31", sql`${t.limiteMensal} IS NULL OR ${t.limiteMensal} BETWEEN 1 AND 31`),
  ],
);

/**
 * Faixas de atendimento por dia da semana (várias por dia, E66). `dia_semana`: 0 = domingo … 6 = sábado.
 * Início e fim são a hora local da Bahia (faixa da semana, não instante): sem conversão para UTC.
 * A sobreposição no mesmo dia é conferida pelo servidor, com a linha do serviço travada.
 */
export const servicoHorario = pgTable(
  "servico_horario",
  {
    id: idUuid(),
    servicoId: uuid()
      .notNull()
      .references(() => servico.id, { onDelete: "cascade" }),
    diaSemana: smallint().notNull(),
    inicio: time().notNull(),
    fim: time().notNull(),
    ...datas,
  },
  (t) => [
    index().on(t.servicoId, t.diaSemana),
    check("servico_horario_dia_0_a_6", sql`${t.diaSemana} BETWEEN 0 AND 6`),
    check("servico_horario_fim_depois_do_inicio", sql`${t.fim} > ${t.inicio}`),
  ],
);

/** Responsáveis pelo serviço (ResponsavelServico, RN19): só pessoas com o perfil Atendimento. */
export const servicoResponsavel = pgTable(
  "servico_responsavel",
  {
    servicoId: uuid()
      .notNull()
      .references(() => servico.id, { onDelete: "cascade" }),
    pessoaId: uuid()
      .notNull()
      .references(() => pessoaEquipe.id, { onDelete: "restrict" }),
    ...datas,
  },
  (t) => [primaryKey({ columns: [t.servicoId, t.pessoaId] }), index().on(t.pessoaId)],
);
