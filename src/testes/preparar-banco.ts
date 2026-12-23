import postgres from "postgres";

import { aplicarMigracoes } from "@/lib/db/migrar";

import { urlBancoTeste, urlBancoTesteAdmin } from "./banco-teste";

/** globalSetup do Vitest: o administrador recria o banco de teste e aplica as migrações; os testes usam o usuário do app (E94). */
export default async function prepararBanco() {
  const urlTeste = new URL(urlBancoTeste());
  const nome = urlTeste.pathname.slice(1);
  const urlAdmin = new URL(urlBancoTesteAdmin());
  urlAdmin.pathname = "/postgres";

  const admin = postgres(urlAdmin.toString(), { max: 1, onnotice: () => {} });
  try {
    await admin.unsafe(`DROP DATABASE IF EXISTS "${nome}" WITH (FORCE)`);
    await admin.unsafe(`CREATE DATABASE "${nome}"`);
  } catch (erro) {
    throw new Error(
      `Não consegui preparar o banco de teste em ${urlAdmin.host}. O Postgres está ligado? (docker compose up -d)\n${String(erro)}`,
    );
  } finally {
    await admin.end();
  }

  await aplicarMigracoes(urlBancoTesteAdmin(), urlTeste.toString());
}
