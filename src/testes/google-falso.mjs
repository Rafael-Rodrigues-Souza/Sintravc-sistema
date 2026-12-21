/**
 * O servidor do Google, simulado (E91), só para os testes: troca o fetch deste processo e responde ao
 * pedido de tokens. O e-mail vem dentro do próprio código (codigoDoGoogle, em ./google.ts).
 * No e2e, entra pelo NODE_OPTIONS do playwright.config.ts. Nenhum arquivo do app importa este: um "modo
 * simulado" ligado por engano em produção deixaria qualquer pessoa entrar.
 */
const original = globalThis.fetch;
const parte = (dados) => Buffer.from(JSON.stringify(dados)).toString("base64url");

globalThis.fetch = async (entrada, opcoes) => {
  const url = typeof entrada === "string" ? entrada : (entrada.url ?? String(entrada));
  if (url !== "https://oauth2.googleapis.com/token") return original(entrada, opcoes);
  const codigo = new URLSearchParams(String(opcoes?.body)).get("code") ?? "";
  if (codigo === "recusado") return Response.json({ error: "invalid_grant" }, { status: 400 });
  const perfil = JSON.parse(Buffer.from(codigo, "base64url").toString());
  return Response.json({
    access_token: "token-de-acesso-falso",
    expires_in: 3599,
    token_type: "Bearer",
    scope: "openid https://www.googleapis.com/auth/userinfo.email",
    id_token: `${parte({ alg: "RS256" })}.${parte(perfil)}.assinatura`,
  });
};
