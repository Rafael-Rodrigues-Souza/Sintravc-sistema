import { sql } from "drizzle-orm";
import { index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import type { TipoDeNotificacao } from "@/lib/notificacoes/textos";

import { dataHora, datas, idUuid } from "./comum";
import { pessoaEquipe } from "./equipe";

/**
 * Notificações do painel (spec §2; RN59, E21). O sino e o painel lateral chegam no #23; quem
 * grava agora é a publicação agendada que falhou (#10). A limpeza de 90 dias é do #25 (E25).
 */
export const notificacaoEquipe = pgTable(
  "notificacao_equipe",
  {
    id: idUuid(),
    pessoaId: uuid()
      .notNull()
      .references(() => pessoaEquipe.id, { onDelete: "cascade" }),
    /** O que aconteceu, no formato área.evento (ex.: "noticia.agendamento_falhou"). */
    tipo: text().$type<TipoDeNotificacao>().notNull(),
    texto: text().notNull(),
    /** Endereço no painel para resolver (ex.: o editor da notícia). */
    link: text(),
    /**
     * Quando preenchida, impede a mesma notificação duas vezes (ex.: “agenda.pendente:<dia>:<serviço>:<pessoa>”,
     * E68): quem grava usa ON CONFLICT DO NOTHING.
     */
    chave: text(),
    lidaEm: dataHora(),
    ...datas,
  },
  (tabela) => [index().on(tabela.pessoaId, tabela.lidaEm), uniqueIndex("notificacao_equipe_chave").on(tabela.chave).where(sql`${tabela.chave} IS NOT NULL`)],
);
