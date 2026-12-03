import { sql } from "drizzle-orm";
import { type AnyPgColumn, boolean, check, index, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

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

/**
 * Agendamento (spec §2.4, E67). Na Fase 1, só a equipe marca (balcão ou telefone) para uma pessoa atendida.
 * Capacidade, 1 ativo por serviço e limite mensal são conferidos na mesma transação, com lock por
 * (pessoa atendida, serviço) e depois por (serviço, início) (RNF05, `agendar()`).
 * Os campos de cancelamento e presença chegam com a #83.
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
    ...datas,
  },
  (t) => [
    index().on(t.servicoId, t.inicio),
    index().on(t.pessoaAtendidaId, t.servicoId, t.estado),
    index().on(t.inicio),
    check("agendamento_fim_depois_do_inicio", sql`${t.fim} > ${t.inicio}`),
    check(
      "agendamento_excecao_com_motivo",
      sql`(${t.excecaoLimite} AND char_length(btrim(coalesce(${t.motivoExcecao}, ''))) BETWEEN 1 AND 500) OR (NOT ${t.excecaoLimite} AND ${t.motivoExcecao} IS NULL)`,
    ),
  ],
);
