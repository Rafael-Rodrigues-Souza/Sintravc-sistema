import { sql } from "drizzle-orm";

import { banco } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Verificação de saúde: a aplicação responde e o banco aceita consultas. A versão é o commit (E81). */
export async function GET() {
  const versao = process.env.VERSAO ?? "local";
  try {
    await banco().execute(sql`select 1`);
    return Response.json({ status: "ok", banco: "ok", versao });
  } catch {
    return Response.json({ status: "erro", banco: "indisponível", versao }, { status: 503 });
  }
}
