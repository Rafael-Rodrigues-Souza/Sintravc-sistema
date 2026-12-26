import { eq } from "drizzle-orm";

import { banco } from "@/lib/db";
import { pessoaEquipe } from "@/lib/db/schema";
import type { Enviar } from "@/lib/email";

import { bloquearSeChegouAoLimite, devolverTentativa, liberarSeOBloqueioVenceu, recusaSemConferir, reservarTentativa } from "./entrar";
import { ipParaOLimite } from "./ip";
import { anotarErroDoIp, esperaDoIp } from "./limite-por-ip";

export type RecusaDaTentativa =
  | { tipo: "errado" }
  | { tipo: "bloqueada"; ate: Date }
  /** Muitos erros desta conexão, em qualquer conta (E92). */
  | { tipo: "limite_ip"; minutos: number };

/**
 * Confere a senha ou o código de quem já está no painel, no mesmo limite do login (RN05, E92, E98):
 * a tentativa é reservada antes de conferir, e o erro conta na conta e na conexão. O bloqueio não
 * encerra a sessão aberta (E98).
 *
 * O acerto só devolve a própria tentativa, sem zerar a contagem: senão, quem soubesse a senha poderia
 * alternar códigos errados e trocas de senha sem nunca ser bloqueado.
 */
export async function conferirNoLimite(
  pessoaId: string,
  conferir: () => Promise<boolean>,
  { cabecalhos, agora, enviar }: { cabecalhos: Headers; agora: Date; enviar: Enviar },
): Promise<{ tipo: "certo" } | RecusaDaTentativa> {
  const ip = ipParaOLimite(cabecalhos);
  const espera = esperaDoIp(ip, agora);
  if (espera) return { tipo: "limite_ip", minutos: espera };

  const [encontrada] = await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, pessoaId));
  if (!encontrada) return { tipo: "errado" };
  const pessoa = await liberarSeOBloqueioVenceu(encontrada, agora);
  if (pessoa.bloqueadaAte && pessoa.bloqueadaAte > agora) return { tipo: "bloqueada", ate: pessoa.bloqueadaAte };

  const reserva = await reservarTentativa(pessoaId, agora);
  if (reserva === undefined) {
    const recusa = await recusaSemConferir(pessoaId, agora);
    return recusa.tipo === "bloqueada" ? recusa : { tipo: "errado" };
  }
  let certo;
  try {
    certo = await conferir();
  } catch (erro) {
    await devolverTentativa(pessoaId);
    throw erro;
  }
  if (certo) {
    await devolverTentativa(pessoaId);
    return { tipo: "certo" };
  }
  anotarErroDoIp(ip, agora);
  const erro = await bloquearSeChegouAoLimite(pessoaId, reserva, { agora, cabecalhos, enviar });
  return erro.tipo === "bloqueada" ? erro : { tipo: "errado" };
}
