import { eq } from "drizzle-orm";

import { banco } from "@/lib/db";
import { pessoaEquipe, sessao } from "@/lib/db/schema";
import { lerEnvAcesso } from "@/lib/env";
import { entraSoComGoogle } from "@/lib/permissoes";

import { auth } from "./auth";
import { COOKIES_DO_DESAFIO, cookiesDe } from "./cookies";
import { liberarSeOBloqueioVenceu } from "./entrar";
import { registrarEntrada } from "./registrar-entrada";
import { voltarSeguro } from "./sessao";

/**
 * Entrar com Google (E91): uma alternativa ao e-mail e senha, para quem já aceitou o convite.
 *
 * 1. enderecoDoGoogle(): o endereço do Google para onde o botão leva.
 * 2. voltarDoGoogle(): a volta. Quem pode entrar é decidido em ./google-regras.ts, antes de haver
 *    sessão. Os perfis de administração seguem para o código (confirmarCodigo); Comunicação e
 *    Atendimento entram direto.
 */

/** Sem as chaves no ambiente, o botão não aparece. */
export function googleLigado(): boolean {
  return Boolean(lerEnvAcesso().GOOGLE_CLIENT_ID);
}

export async function enderecoDoGoogle({ voltar }: { voltar?: string } = {}, { cabecalhos = new Headers() }: { cabecalhos?: Headers } = {}) {
  const { response, headers } = await auth().api.signInSocial({
    body: { provider: "google", callbackURL: voltarSeguro(voltar), disableRedirect: true },
    headers: cabecalhos,
    returnHeaders: true,
  });
  if (!response.url) throw new Error("O Better Auth não devolveu o endereço do Google.");
  return { url: response.url, cabecalhos: headers };
}

export type ResultadoDoGoogle =
  | { tipo: "precisa_codigo"; voltar: string; cabecalhos: Headers }
  | { tipo: "entrou"; pessoaId: string; voltar: string; cabecalhos: Headers }
  /** Resposta única para tudo o que não entrou: a tela não diz o motivo. */
  | { tipo: "recusado" };

export async function voltarDoGoogle(
  consulta: Record<string, string>,
  { cabecalhos = new Headers(), agora = new Date() }: { cabecalhos?: Headers; agora?: Date } = {},
): Promise<ResultadoDoGoogle> {
  const resposta = await auth().api.callbackOAuth({
    params: { id: "google" },
    query: consulta,
    headers: cabecalhos,
    asResponse: true,
  });
  const cookies = cookiesDe(resposta.headers);
  // No sucesso, o Better Auth redireciona para o callbackURL, que já saiu do voltarSeguro().
  const voltar = voltarSeguro(resposta.headers.get("location"));

  if (COOKIES_DO_DESAFIO.some((nome) => cookies.includes(`${nome}=`))) {
    return { tipo: "precisa_codigo", voltar, cabecalhos: resposta.headers };
  }

  const aberta = await auth().api.getSession({ headers: new Headers({ cookie: cookies }) });
  if (!aberta) return { tipo: "recusado" };

  try {
    const [encontrada] = await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, aberta.user.id));
    if (!encontrada) throw new Error("A pessoa da sessão não existe.");
    // Trava final: cobre quem virou administrador no meio do caminho, depois do hook de ./desafio-google.ts.
    if (!entraSoComGoogle(encontrada.perfil)) throw new Error("Este perfil precisa do código do sistema.");
    const pessoa = await liberarSeOBloqueioVenceu(encontrada, agora);
    await banco().transaction(async (tx) => {
      await tx.update(pessoaEquipe).set({ tentativasErradas: 0, ultimoAcesso: agora }).where(eq(pessoaEquipe.id, pessoa.id));
      await registrarEntrada(tx, pessoa, { cabecalhos, agora, detalhe: { metodo: "google" } });
    });
    return { tipo: "entrou", pessoaId: pessoa.id, voltar, cabecalhos: resposta.headers };
  } catch (erro) {
    // Sem o registro de acesso, o painel não abre (E90): a sessão recém-criada é apagada.
    await banco().delete(sessao).where(eq(sessao.id, aberta.session.id));
    throw erro;
  }
}
