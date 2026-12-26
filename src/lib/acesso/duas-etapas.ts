import { createOTP } from "@better-auth/utils/otp";
import QRCode from "qrcode";
import { symmetricDecrypt } from "better-auth/crypto";

import { auth } from "./auth";
import { OPCOES_TOTP } from "./opcoes-totp";

/**
 * Duas etapas no aceite do convite (E37). O segredo é gerado e guardado pelo plugin twoFactor
 * (enableTwoFactor), criptografado com BETTER_AUTH_SECRET. Aqui só o lemos, com a mesma
 * biblioteca e as mesmas opções do plugin (OPCOES_TOTP), para mostrar o QR code e conferir
 * o primeiro código sem trocar o cookie da sessão no meio do fluxo.
 */
const EMISSOR = "SINTRAVC";

type RegistroDuasEtapas = { id: string; secret: string; verified?: boolean | null };

/** O registro das duas etapas da pessoa no plugin (segredo, códigos), com o contexto do Better Auth. */
export async function registroDuasEtapas(pessoaId: string) {
  const contexto = await auth().$context;
  const registro = await contexto.adapter.findOne<RegistroDuasEtapas>({
    model: "twoFactor",
    where: [{ field: "userId", value: pessoaId }],
  });
  return { contexto, registro };
}

async function segredoDe(pessoaId: string): Promise<string | undefined> {
  const { contexto, registro } = await registroDuasEtapas(pessoaId);
  if (!registro) return undefined;
  return symmetricDecrypt({ key: contexto.secretConfig, data: registro.secret });
}

/** O conteúdo do QR code (otpauth://) e a chave para digitar no aplicativo. */
export async function dadosDoQr(
  pessoaId: string,
  email: string,
): Promise<{ uri: string; chave: string } | undefined> {
  const segredo = await segredoDe(pessoaId);
  return segredo ? qrDoSegredo(segredo, email) : undefined;
}

/** O mesmo, de um segredo que ainda não vale (troca do aparelho, E98). */
export function qrDoSegredo(segredo: string, email: string): { uri: string; chave: string } {
  const uri = createOTP(segredo, OPCOES_TOTP).url(EMISSOR, email);
  return { uri, chave: new URL(uri).searchParams.get("secret") ?? "" };
}

/** O código do aplicativo confere com o segredo da pessoa? */
export async function conferirCodigoDoApp(pessoaId: string, codigo: string): Promise<boolean> {
  const segredo = await segredoDe(pessoaId);
  return segredo ? codigoConfere(segredo, codigo) : false;
}

export function codigoConfere(segredo: string, codigo: string): Promise<boolean> {
  return createOTP(segredo, OPCOES_TOTP).verify(codigo.replace(/\D/g, ""));
}

/** Marca o segredo como conferido no registro do plugin. As duas etapas só valem com a pessoa ativa nelas. */
export async function marcarSegredoConferido(pessoaId: string): Promise<void> {
  const { contexto, registro } = await registroDuasEtapas(pessoaId);
  if (!registro) throw new Error("A pessoa ainda não tem o segredo das duas etapas.");
  await contexto.adapter.update({
    model: "twoFactor",
    where: [{ field: "id", value: registro.id }],
    update: { verified: true },
  });
}

/** Marca as duas etapas como ativas, pelo próprio Better Auth (pessoa e registro do plugin). */
export async function ativarDuasEtapas(pessoaId: string): Promise<void> {
  await marcarSegredoConferido(pessoaId);
  const contexto = await auth().$context;
  await contexto.internalAdapter.updateUser(pessoaId, { twoFactorEnabled: true });
}

/** O QR code do endereço otpauth://, como imagem SVG em data URI, para o convite e a reativação. */
export async function qrEmDataUri(uri: string): Promise<string> {
  const svg = await QRCode.toString(uri, { type: "svg", margin: 1, color: { dark: "#0a1733", light: "#ffffff" } });
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
