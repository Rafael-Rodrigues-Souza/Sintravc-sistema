import type postgres from "postgres";

/**
 * O usuário do app no Postgres (E94): lê e grava os dados, mas não é administrador nem dono das tabelas.
 * Na Atividade, só lê e insere (RN18). Roda depois de cada migração, com a conexão do administrador,
 * para uma tabela nova nunca ficar sem permissão. Pode ser repetido.
 */
export async function aplicarPermissoes(admin: postgres.Sql, urlDoApp: string) {
  const url = new URL(urlDoApp);
  const usuario = decodeURIComponent(url.username);
  const senha = decodeURIComponent(url.password);
  const [conexao] = await admin<{ usuario: string }[]>`SELECT current_user AS usuario`;
  if (!usuario || !senha) throw new Error("DATABASE_URL precisa do usuário e da senha do app.");
  if (usuario === conexao?.usuario) {
    throw new Error("O usuário da DATABASE_URL não pode ser o administrador do banco (DATABASE_URL_ADMIN). Use outro, como sintravc_app.");
  }

  await admin.begin(async (tx) => {
    const [existe] = await tx`SELECT 1 FROM pg_roles WHERE rolname = ${usuario}`;
    if (!existe) await tx`CREATE ROLE ${tx(usuario)}`;
    // Senha não aceita parâmetro no ALTER ROLE: o format do próprio banco faz as aspas.
    const [comando] = await tx<{ texto: string }[]>`
      SELECT format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L', ${usuario}::text, ${senha}::text) AS texto`;
    await tx.unsafe(comando!.texto);

    await tx`GRANT USAGE ON SCHEMA public TO ${tx(usuario)}`;
    await tx`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${tx(usuario)}`;
    await tx`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${tx(usuario)}`;
    await tx`REVOKE UPDATE, DELETE ON atividade FROM ${tx(usuario)}`;

    // O pg-boss cria e atualiza as próprias tabelas: o app é dono só deste esquema. O que o administrador
    // tinha instalado antes muda de dono no lugar, sem tocar nos pedidos da fila.
    await tx`CREATE SCHEMA IF NOT EXISTS pgboss`;
    const trocas = await tx<{ texto: string }[]>`
      SELECT format('ALTER SCHEMA pgboss OWNER TO %I', ${usuario}::text) AS texto
        FROM pg_namespace WHERE nspname = 'pgboss' AND nspowner <> ${usuario}::regrole
      UNION ALL
      SELECT format('ALTER TABLE %s OWNER TO %I', c.oid::regclass, ${usuario}::text)
        FROM pg_class c WHERE c.relnamespace = 'pgboss'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm') AND c.relowner <> ${usuario}::regrole
      UNION ALL
      SELECT format('ALTER ROUTINE %s OWNER TO %I', p.oid::regprocedure, ${usuario}::text)
        FROM pg_proc p WHERE p.pronamespace = 'pgboss'::regnamespace AND p.proowner <> ${usuario}::regrole
      UNION ALL
      SELECT format('ALTER TYPE %s OWNER TO %I', t.oid::regtype, ${usuario}::text)
        FROM pg_type t WHERE t.typnamespace = 'pgboss'::regnamespace AND t.typtype IN ('e', 'd') AND t.typowner <> ${usuario}::regrole`;
    for (const { texto } of trocas) await tx.unsafe(texto);
  });
}
