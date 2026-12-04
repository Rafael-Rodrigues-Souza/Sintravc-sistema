import postgres from "postgres";

import { ambienteE2E } from "../playwright.config";

/** Uma consulta direta no banco do e2e, para montar o que já existia antes do teste e conferir o resultado. */
export async function consultar<T extends object>(consulta: (sql: postgres.Sql) => Promise<T[]>) {
  const sql = postgres(ambienteE2E.DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    return await consulta(sql);
  } finally {
    await sql.end();
  }
}
