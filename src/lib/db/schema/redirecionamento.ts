import { pgTable, text } from "drizzle-orm/pg-core";

import { datas } from "./comum";

/**
 * Endereços do site antigo que levam ao site novo (B2, D7, E75). Carregada pelo
 * `pnpm importar-redirecionamentos`; o proxy responde sempre 301 (permanente) com o destino.
 * `origem` passa por `normalizarCaminho` antes de gravar e antes de procurar.
 */
export const redirecionamentoUrl = pgTable("redirecionamento_url", {
  origem: text().primaryKey(),
  destino: text().notNull(),
  ...datas,
});
