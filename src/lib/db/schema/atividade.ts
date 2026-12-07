import { index, jsonb, pgEnum, pgTable, text } from "drizzle-orm/pg-core";

import { dataHora, idUuid } from "./comum";

export const atorTipo = pgEnum("ator_tipo", ["pessoa", "sistema", "associado"]);

/**
 * Registro de auditoria (spec §2.3, RN18). Só inserção: um trigger no banco
 * bloqueia UPDATE, DELETE e TRUNCATE (drizzle/0002). Grave sempre com registrarAtividade().
 */
export const atividade = pgTable("atividade", {
  id: idUuid(),
  quando: dataHora().notNull().defaultNow(),
  atorTipo: atorTipo().notNull(),
  atorId: text(),
  acao: text().notNull(),
  area: text().notNull(),
  alvoTipo: text().notNull(),
  alvoId: text().notNull(),
  alvoRotulo: text().notNull(),
  detalhe: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  motivo: text(),
},
// O histórico de um item (ex.: o atendimento, E68) lê pela dupla (alvo_tipo, alvo_id). A tela Atividade (E73)
// lê do mais novo ao mais antigo, por período, e filtra por pessoa ou área.
(t) => [
  index().on(t.alvoTipo, t.alvoId),
  index("atividade_quando_id_idx").on(t.quando.desc(), t.id.desc()),
  index("atividade_ator_quando_idx").on(t.atorId, t.quando.desc()),
  index("atividade_area_quando_idx").on(t.area, t.quando.desc()),
]);
