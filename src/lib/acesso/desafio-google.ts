import { createAuthMiddleware } from "better-auth/api";
import { deleteSessionCookie } from "better-auth/cookies";
import { generateRandomString } from "better-auth/crypto";

import { entraSoComGoogle, type Perfil } from "@/lib/permissoes";

import { PREFIXO_DESAFIO_GOOGLE } from "./cookies";

/** O mesmo prazo do desafio aberto pela senha (o padrão do plugin twoFactor). */
const PRAZO_SEGUNDOS = 10 * 60;

/**
 * O plugin twoFactor só pede o código depois da senha: pelo Google, a sessão nasceria pronta. Aqui,
 * quem tem perfil de administração perde essa sessão, que ainda não chegou ao navegador, e recebe o
 * mesmo desafio que a senha abre, conferido por confirmarCodigo() (E91, RNF02).
 */
export const pedirCodigoDepoisDoGoogle = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== "/callback/:id") return;
  const nova = ctx.context.newSession;
  if (!nova || entraSoComGoogle(nova.user.perfil as Perfil)) return;

  deleteSessionCookie(ctx, true);
  await ctx.context.internalAdapter.deleteSession(nova.session.token);
  ctx.context.setNewSession(null);

  const identificador = `${PREFIXO_DESAFIO_GOOGLE}${generateRandomString(20)}`;
  const expiresAt = new Date(Date.now() + PRAZO_SEGUNDOS * 1000);
  // As duas linhas que o plugin espera: de quem é o desafio e quantas tentativas ele já teve.
  await ctx.context.internalAdapter.createVerificationValue({ identifier: identificador, value: nova.user.id, expiresAt });
  await ctx.context.internalAdapter.createVerificationValue({ identifier: `2fa-attempts-${identificador}`, value: "0", expiresAt });
  const cookie = ctx.context.createAuthCookie("two_factor", { maxAge: PRAZO_SEGUNDOS });
  await ctx.setSignedCookie(cookie.name, identificador, ctx.context.secret, cookie.attributes);
});
