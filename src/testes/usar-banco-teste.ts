import { afterAll } from "vitest";

import { fecharBanco } from "@/lib/db";

import { urlBancoTeste } from "./banco-teste";

// Todo teste de integração fala com o banco de teste, nunca com o de desenvolvimento.
// Idempotente: o arquivo roda uma vez por arquivo de teste, no mesmo processo.
process.env.DATABASE_URL_TESTE ??= urlBancoTeste();
process.env.DATABASE_URL = process.env.DATABASE_URL_TESTE;
process.env.BETTER_AUTH_SECRET ??= "chave-dos-testes-de-integracao-com-mais-de-32-caracteres";
process.env.URL_SITE ??= "http://localhost:3000";
// Entrar com Google (E91): as respostas vêm do google-falso.mjs.
process.env.GOOGLE_CLIENT_ID = "google-de-teste";
process.env.GOOGLE_CLIENT_SECRET = "segredo-de-teste";

afterAll(async () => {
  await fecharBanco();
});
