import { DrizzleQueryError } from "drizzle-orm";

/**
 * O erro para o log, sem os valores da consulta: o do Drizzle traz os parâmetros na mensagem, e o do
 * Postgres pode trazer a linha inteira. Use onde a consulta grava segredo, senha ou código (E98).
 */
export function erroSemValores(erro: unknown): unknown {
  if (!(erro instanceof DrizzleQueryError)) return erro;
  const { code, table_name, constraint_name } = (erro.cause ?? {}) as Record<string, unknown>;
  return { consulta: erro.query, codigo: code, tabela: table_name, restricao: constraint_name };
}
