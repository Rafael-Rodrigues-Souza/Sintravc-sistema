/** O Drizzle embrulha o erro do Postgres; a mensagem do trigger fica em `cause`. */
export async function erroDoBanco(consulta: Promise<unknown>): Promise<string> {
  try {
    await consulta;
  } catch (erro) {
    const causa = erro instanceof Error && erro.cause instanceof Error ? erro.cause : erro;
    return causa instanceof Error ? causa.message : String(causa);
  }
  throw new Error("a consulta deveria ter falhado");
}
