import { sql } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { aplicarMigracoes } from "@/lib/db/migrar";
import { criarTrabalhador } from "@/lib/tarefas/trabalhador";
import { urlBancoTeste, urlBancoTesteAdmin } from "@/testes/banco-teste";
import { erroDoBanco } from "@/testes/erro-do-banco";

describe("a conexão do app não é a do administrador (E94)", () => {
  it("não tem poder de administrador nem é dona das tabelas do sistema", async () => {
    const [papel] = await banco().execute(
      sql`SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls FROM pg_roles WHERE rolname = current_user`,
    );
    expect(papel).toEqual({ rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolreplication: false, rolbypassrls: false });
    const donas = await banco().execute(sql`SELECT tablename FROM pg_tables WHERE schemaname IN ('public', 'drizzle') AND tableowner = current_user`);
    expect(donas).toHaveLength(0);
  });

  it.each([
    ["desligar o gatilho da Atividade", "ALTER TABLE atividade DISABLE TRIGGER ALL", /must be owner/],
    ["alterar a Atividade", "UPDATE atividade SET motivo = 'x'", /permission denied for table atividade/],
    ["apagar a Atividade", "DELETE FROM atividade", /permission denied for table atividade/],
    ["esvaziar a Atividade", "TRUNCATE atividade", /permission denied for table atividade/],
    ["executar programas no servidor", "COPY (SELECT 1) TO PROGRAM 'true'", /permission denied to COPY/],
    ["criar tabelas no esquema do sistema", "CREATE TABLE public.intrusa (id int)", /permission denied for schema public/],
  ])("não consegue %s", async (_, comando, recusa) => {
    // Sempre desfeito no fim, para uma falha deste teste não estragar o banco dos outros.
    const tentativa = banco().transaction(async (tx) => {
      await tx.execute(sql.raw(comando));
      throw new Error("o banco aceitou o comando");
    });
    expect(await erroDoBanco(tentativa)).toMatch(recusa);
  });
});

describe("permissões aplicadas com as migrações (E94)", () => {
  const comNome = (url: string, nome: string) => Object.assign(new URL(url), { pathname: `/${nome}` }).toString();
  const NOME = `${new URL(urlBancoTeste()).pathname.slice(1)}_permissoes`;
  const urlApp = comNome(urlBancoTeste(), NOME);
  const urlAdmin = comNome(urlBancoTesteAdmin(), NOME);
  const servidor = postgres(comNome(urlBancoTesteAdmin(), "postgres"), { max: 1, onnotice: () => {} });
  let admin: postgres.Sql;

  beforeAll(async () => {
    await servidor.unsafe(`DROP DATABASE IF EXISTS "${NOME}" WITH (FORCE)`);
    await servidor.unsafe(`CREATE DATABASE "${NOME}"`);
    admin = postgres(urlAdmin, { max: 1, onnotice: () => {} });
  }, 60_000);
  afterAll(async () => {
    await admin.end();
    await servidor.unsafe(`DROP DATABASE IF EXISTS "${NOME}" WITH (FORCE)`);
    await servidor.end();
  }, 60_000);

  it("a fila que já existia, do administrador, passa para o app sem perder o agendamento", async () => {
    // Como a homologação antes da troca: o pg-boss instalado pelo administrador, com um pedido na fila.
    const antiga = new PgBoss({ connectionString: urlAdmin, schema: "pgboss" });
    await antiga.start();
    await antiga.createQueue("publicar-agendado", { policy: "short" });
    const pedido = await antiga.send("publicar-agendado", { conteudoId: "antes-da-troca" }, { startAfter: new Date(Date.now() + 3_600_000) });
    await antiga.stop({ graceful: false });

    await aplicarMigracoes(urlAdmin, urlApp);

    const trabalhador = await criarTrabalhador({ url: urlApp, enviar: async () => ({ idMensagem: "1" }) });
    try {
      const [guardado] = await admin`SELECT state, data FROM pgboss.job WHERE id = ${pedido}`;
      expect(guardado).toEqual({ state: "created", data: { conteudoId: "antes-da-troca" } });
    } finally {
      await trabalhador.parar();
    }
  }, 60_000);

  it("uma tabela nova funciona no app depois da migração, sem passo manual", async () => {
    await admin`CREATE TABLE tabela_nova (id int GENERATED ALWAYS AS IDENTITY, nome text)`;
    await aplicarMigracoes(urlAdmin, urlApp);
    const app = postgres(urlApp, { max: 1 });
    try {
      await app`INSERT INTO tabela_nova (nome) VALUES ('a')`;
      expect(await app`UPDATE tabela_nova SET nome = 'b' RETURNING nome`).toEqual([{ nome: "b" }]);
      await app`DELETE FROM tabela_nova`;
    } finally {
      await app.end();
    }
  }, 60_000);

  it("recusa usar o mesmo usuário para o app e para o administrador", async () => {
    await expect(aplicarMigracoes(urlAdmin, urlAdmin)).rejects.toThrow(/DATABASE_URL.*não pode ser o administrador/);
  });
});
