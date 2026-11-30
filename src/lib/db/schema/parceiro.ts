import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgEnum, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { dataHora, datas, idUuid } from "./comum";
import { categoria } from "./conteudo";
import { pessoaEquipe } from "./equipe";
import { midia } from "./midia";

export const estadoParceiro = pgEnum("estado_parceiro", ["rascunho", "agendado", "publicado", "arquivado"]);
export const publicoParceiro = pgEnum("publico_parceiro", ["associado", "associado_dependentes"]);

/**
 * Parceiro de benefícios (spec §2.2, RF47, RN57, E12, E64). Só o ADM mexe (RN08).
 * - As datas são dias no horário da Bahia: `comeca_em` é o início do dia escolhido e `vence_em` é o
 *   início do dia seguinte ao “Válido até” (exclusivo). Vazios = sem limite.
 * - O site segue o relógio: mostra o agendado ou publicado com `comeca_em ≤ agora < vence_em`.
 *   A T06 só acerta o `estado` (agendado → publicado; vencido → arquivado) e grava a Atividade.
 * - Logo, categoria e desconto podem faltar só no rascunho (a regra de publicar é do servidor).
 * - `desconto_nao_divulgado`: a empresa não deixa divulgar o valor. O percentual fica vazio e o site
 *   mostra “Desconto para associados” (E64).
 * - O logo fica preso pelo MidiaUso (`dono_tipo = 'parceiro'`).
 * - `ja_publicado`: esteve no site alguma vez; daí em diante não se exclui, só se arquiva (E07).
 */
export const parceiro = pgTable(
  "parceiro",
  {
    id: idUuid(),
    nome: text().notNull(),
    descricao: text(),
    logoMidiaId: uuid().references(() => midia.id, { onDelete: "restrict" }),
    categoriaId: uuid().references(() => categoria.id, { onDelete: "set null" }),
    descontoPct: integer(),
    descontoNaoDivulgado: boolean().notNull().default(false),
    comoUsar: text(),
    publico: publicoParceiro().notNull().default("associado"),
    comecaEm: dataHora(),
    venceEm: dataHora(),
    enderecoOuSite: text(),
    estado: estadoParceiro().notNull().default("rascunho"),
    jaPublicado: boolean().notNull().default(false),
    publicadoEm: dataHora(),
    arquivadoEm: dataHora(),
    criadoPor: uuid()
      .notNull()
      .references(() => pessoaEquipe.id),
    atualizadoPor: uuid()
      .notNull()
      .references(() => pessoaEquipe.id),
    ...datas,
  },
  (t) => [
    index().on(t.estado, t.venceEm),
    check("parceiro_nome_ate_80", sql`char_length(btrim(${t.nome})) BETWEEN 1 AND 80`),
    check("parceiro_desconto_0_a_100", sql`${t.descontoPct} IS NULL OR ${t.descontoPct} BETWEEN 0 AND 100`),
    check("parceiro_vence_depois_de_comecar", sql`${t.comecaEm} IS NULL OR ${t.venceEm} IS NULL OR ${t.venceEm} > ${t.comecaEm}`),
    check(
      "parceiro_completo_fora_do_rascunho",
      sql`${t.estado} = 'rascunho' OR (${t.logoMidiaId} IS NOT NULL AND (${t.descontoPct} IS NOT NULL OR ${t.descontoNaoDivulgado}))`,
    ),
    check("parceiro_desconto_nao_divulgado_sem_valor", sql`NOT ${t.descontoNaoDivulgado} OR ${t.descontoPct} IS NULL`),
  ],
);
