import { eq } from "drizzle-orm";

import { banco } from "@/lib/db";
import { pessoaEquipe } from "@/lib/db/schema";

/**
 * Quem pode entrar pelo Google (E91). O Better Auth chama esta função (user.validateUserInfo, em
 * auth.ts) antes de ligar a conta e de criar a sessão. Confere a cada entrada, também com a conta já
 * ligada: o e-mail no Google e a situação da pessoa podem ter mudado desde a última vez.
 *
 * Quem teve as duas etapas redefinidas pelo ADM entra com a senha e as ativa de novo antes (E41).
 */
export async function podeEntrarPeloGoogle(
  conta: { id?: unknown; email?: string | null; emailVerified?: boolean },
  agora = new Date(),
): Promise<boolean> {
  if (typeof conta.id !== "string" || conta.emailVerified !== true || !conta.email) return false;
  const [pessoa] = await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, conta.id));
  return (
    pessoa !== undefined &&
    pessoa.situacao === "ativa" &&
    pessoa.emailVerificado &&
    pessoa.duasEtapasAtivas &&
    !(pessoa.bloqueadaAte && pessoa.bloqueadaAte > agora) &&
    pessoa.email.toLowerCase() === conta.email.toLowerCase()
  );
}
