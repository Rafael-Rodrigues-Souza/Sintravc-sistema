/** O código que o Google falso (google-falso.mjs) troca pelos dados desta conta. */
export function codigoDoGoogle({
  email,
  sub = `google-${email.toLowerCase()}`,
  confirmado = true,
}: {
  email: string;
  /** O identificador da conta no Google, que não muda quando o e-mail muda. */
  sub?: string;
  confirmado?: boolean;
}): string {
  return Buffer.from(JSON.stringify({ sub, email, email_verified: confirmado })).toString("base64url");
}
