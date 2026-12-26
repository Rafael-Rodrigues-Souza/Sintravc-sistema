import { and, eq, inArray, like } from "drizzle-orm";

import type { Transacao } from "@/lib/db";
import { verificacao } from "@/lib/db/schema";

/**
 * Apaga os desafios das duas etapas ainda abertos da pessoa (senha certa, falta o código), e a
 * contagem de tentativas de cada um. Quem estava na tela do código volta para o começo (#151, E92).
 * Os desafios são do plugin twoFactor ("2fa-…") e do Google ("2fa-google-…"): o valor é o id da pessoa.
 * A troca de aparelho pendente sai junto (E98).
 */
export async function encerrarDesafios(tx: Transacao, pessoaId: string) {
  await apagarTrocaDeAparelho(tx, pessoaId);
  const apagados = await tx
    .delete(verificacao)
    .where(and(eq(verificacao.valor, pessoaId), like(verificacao.identificador, "2fa-%")))
    .returning({ identificador: verificacao.identificador });
  if (apagados.length === 0) return;
  await tx.delete(verificacao).where(inArray(verificacao.identificador, apagados.map((d) => `2fa-attempts-${d.identificador}`)));
}

/**
 * O pedido de troca do aparelho das duas etapas ainda sem confirmar (E98): o identificador leva a pessoa
 * e a sessão, e o valor, o segredo novo criptografado. Não começa com "2fa-", que é dos desafios do login.
 */
export const PREFIXO_TROCA_DE_APARELHO = "trocar-aparelho:";

/** Apaga os pedidos de troca de aparelho da pessoa, em qualquer sessão. */
export async function apagarTrocaDeAparelho(tx: Transacao, pessoaId: string) {
  await tx.delete(verificacao).where(like(verificacao.identificador, `${PREFIXO_TROCA_DE_APARELHO}${pessoaId}:%`));
}
