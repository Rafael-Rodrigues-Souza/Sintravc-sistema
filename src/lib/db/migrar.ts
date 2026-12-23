import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

import { aplicarPermissoes } from "./permissoes";

/** Aplica as migrações pendentes da pasta drizzle/ com o administrador e as permissões do usuário do app (E94). */
export async function aplicarMigracoes(urlAdmin: string, urlDoApp: string) {
  const conexao = postgres(urlAdmin, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(conexao), { migrationsFolder: "./drizzle" });
    await aplicarPermissoes(conexao, urlDoApp);
  } finally {
    await conexao.end();
  }
}
