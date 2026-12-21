import { and, eq, ne } from "drizzle-orm";

import { registrarAtividade } from "@/lib/atividade";
import { banco } from "@/lib/db";
import { pessoaEquipe, sessao } from "@/lib/db/schema";
import { enviarEmail, type Enviar } from "@/lib/email";

import { auth } from "./auth";
import { gerarCodigosRecuperacao } from "./codigos-recuperacao";
import { conferirCodigoDoApp, dadosDoQr, marcarSegredoConferido } from "./duas-etapas";
import { bloquearSeChegouAoLimite, devolverTentativa, liberarSeOBloqueioVenceu, recusaSemConferir, reservarTentativa } from "./entrar";
import { registrarEntrada } from "./registrar-entrada";

/**
 * Ativar as duas etapas de novo, depois de o ADM redefini-las (E41, CA-US43.1). A pessoa entra
 * com e-mail e senha (entrar() devolve "ativar_duas_etapas" e o plugin gera o segredo) e cai
 * aqui, com a sessão que ainda não abre o painel. É o passo 2 do convite, sem o token.
 */

type Pessoa = { id: string; nome: string; email: string };

/** A pessoa desta sessão, se ela está ativa e ainda sem as duas etapas. */
async function pessoaParaReativar(cabecalhos: Headers): Promise<(Pessoa & { sessaoId: string }) | undefined> {
  const resultado = await auth().api.getSession({ headers: cabecalhos });
  if (!resultado) return undefined;
  const [pessoa] = await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, resultado.user.id));
  if (!pessoa || pessoa.situacao !== "ativa" || pessoa.duasEtapasAtivas) return undefined;
  return { id: pessoa.id, nome: pessoa.nome, email: pessoa.email, sessaoId: resultado.session.id };
}

export type EtapaDaReativacao = { tipo: "sem_sessao" } | { tipo: "qr"; pessoa: Pessoa; uri: string; chave: string };

export async function etapaDaReativacao(cabecalhos: Headers): Promise<EtapaDaReativacao> {
  const pessoa = await pessoaParaReativar(cabecalhos);
  const qr = pessoa && (await dadosDoQr(pessoa.id, pessoa.email));
  if (!pessoa || !qr) return { tipo: "sem_sessao" };
  return { tipo: "qr", pessoa, ...qr };
}

export type ResultadoReativacao =
  | { tipo: "ok"; codigos: string[] }
  | { tipo: "codigo_errado" }
  | { tipo: "bloqueada"; ate: Date }
  | { tipo: "sem_sessao" };

/**
 * Confere o primeiro código do aplicativo, ativa as duas etapas e gera os códigos de recuperação
 * (RN49), que só existem no retorno. O código errado conta com a senha errada e bloqueia como o
 * login (RN05).
 *
 * O segredo e os códigos são gravados pelo adaptador do Better Auth, fora da transação, como no
 * aceite do convite. A transação junta o que abre o painel (duas_etapas_ativas) e a Atividade
 * e o registro de acesso (E90): sem o registro, a pessoa não entra (E41).
 */
export async function confirmarReativacao(
  dados: { codigo: string },
  { cabecalhos, agora = new Date(), enviar = enviarEmail }: { cabecalhos: Headers; agora?: Date; enviar?: Enviar },
): Promise<ResultadoReativacao> {
  const encontrada = await pessoaParaReativar(cabecalhos);
  if (!encontrada) return { tipo: "sem_sessao" };
  const [linha] = await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, encontrada.id));
  if (!linha) return { tipo: "sem_sessao" };
  const atual = await liberarSeOBloqueioVenceu(linha, agora);
  if (atual.bloqueadaAte && atual.bloqueadaAte > agora) return { tipo: "bloqueada", ate: atual.bloqueadaAte };

  // Como no login: a tentativa é reservada antes de conferir (RN05, E92).
  const reserva = await reservarTentativa(atual.id, agora);
  if (reserva === undefined) {
    const recusa = await recusaSemConferir(atual.id, agora);
    return recusa.tipo === "bloqueada" ? recusa : { tipo: "codigo_errado" };
  }
  let certo;
  try {
    certo = await conferirCodigoDoApp(atual.id, dados.codigo);
  } catch (erro) {
    await devolverTentativa(atual.id);
    throw erro;
  }
  if (!certo) {
    const erro = await bloquearSeChegouAoLimite(atual.id, reserva, { agora, cabecalhos, enviar });
    return erro.tipo === "bloqueada" ? erro : { tipo: "codigo_errado" };
  }

  await marcarSegredoConferido(atual.id);
  const codigos = await gerarCodigosRecuperacao(atual.id);
  await banco().transaction(async (tx) => {
    await tx
      .update(pessoaEquipe)
      .set({ duasEtapasAtivas: true, ultimoAcesso: agora, tentativasErradas: 0 })
      .where(eq(pessoaEquipe.id, atual.id));
    // As outras sessões abertas com a senha esperavam as duas etapas: não viram sessão do painel (E92).
    await tx.delete(sessao).where(and(eq(sessao.pessoaId, atual.id), ne(sessao.id, encontrada.sessaoId)));
    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: atual.id },
      acao: "acesso.ativar_duas_etapas",
      area: "acesso",
      alvo: { tipo: "pessoa_equipe", id: atual.id, rotulo: atual.nome },
      detalhe: { navegador: cabecalhos.get("user-agent") ?? undefined },
    });
    await registrarEntrada(tx, atual, { cabecalhos, agora, detalhe: { metodo: "aplicativo" } });
  });
  return { tipo: "ok", codigos };
}
