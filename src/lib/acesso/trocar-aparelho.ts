import { generateRandomString, symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";
import { and, eq, gt, ne } from "drizzle-orm";

import { registrarAtividade } from "@/lib/atividade";
import { banco, type Transacao } from "@/lib/db";
import { duasEtapas, pessoaEquipe, sessao, verificacao } from "@/lib/db/schema";
import { enviarEmail, type Enviar } from "@/lib/email";
import { exigir } from "@/lib/permissoes";

import { hashAtual } from "./alterar-senha";
import { auth } from "./auth";
import { avisarAparelhoTrocado } from "./avisos";
import { codigoDeRecuperacaoVale, criarCodigosRecuperacao } from "./codigos-recuperacao";
import { apagarTrocaDeAparelho, encerrarDesafios, PREFIXO_TROCA_DE_APARELHO } from "./desafios";
import { codigoConfere, conferirCodigoDoApp, qrDoSegredo } from "./duas-etapas";
import type { PessoaLogada } from "./sessao-da-equipe";
import { conferirNoLimite, type RecusaDaTentativa } from "./tentativa-no-painel";

/**
 * Trocar o aparelho das duas etapas pelo menu da conta (US45, RN49; E98), em dois passos. O aparelho
 * e os códigos antigos valem até o código certo do aparelho novo. A pessoa e a sessão vêm sempre da
 * sessão, nunca da tela.
 */

/** Quanto tempo o QR code do aparelho novo vale. Limite técnico, não regra do sindicato (E71). */
export const MINUTOS_PARA_TROCAR = 10;

type Pessoa = Pick<PessoaLogada, "id" | "nome" | "email" | "quem" | "sessaoId">;
type Opcoes = { cabecalhos?: Headers; agora?: Date; enviar?: Enviar };
/** Com que código a pessoa provou que é ela, no passo 1. */
type Metodo = "aplicativo" | "codigo_recuperacao";
type ValorDoPedido = { segredo: string; metodo: Metodo };

const identificadorDe = (pessoa: Pessoa) => `${PREFIXO_TROCA_DE_APARELHO}${pessoa.id}:${pessoa.sessaoId}`;

const segredoAtual = async (db: Transacao | ReturnType<typeof banco>, pessoaId: string) =>
  (await db.select({ segredo: duasEtapas.segredo }).from(duasEtapas).where(eq(duasEtapas.pessoaId, pessoaId)))[0]?.segredo;

/**
 * Trava a pessoa e confere se a troca ainda pode seguir: um ADM pode ter desativado a pessoa ou
 * redefinido as duas etapas, e a sessão pode ter sido encerrada, com o QR code aberto.
 */
async function travarSeAindaPode(tx: Transacao, pessoa: Pessoa): Promise<boolean> {
  const [atual] = await tx
    .select({ situacao: pessoaEquipe.situacao, duasEtapasAtivas: pessoaEquipe.duasEtapasAtivas })
    .from(pessoaEquipe)
    .where(eq(pessoaEquipe.id, pessoa.id))
    .for("update");
  const [aberta] = await tx
    .select({ id: sessao.id })
    .from(sessao)
    .where(and(eq(sessao.id, pessoa.sessaoId), eq(sessao.pessoaId, pessoa.id)));
  return atual?.situacao === "ativa" && atual.duasEtapasAtivas && aberta !== undefined;
}

export type ResultadoComecarTroca =
  | { tipo: "ok"; uri: string; chave: string; expiraEm: Date }
  /** "errado": a senha ou o código, sem dizer qual. */
  | RecusaDaTentativa
  | { tipo: "sem_sessao" };

/**
 * Passo 1: confere a senha e um código do aparelho atual (ou de recuperação) numa tentativa só, e
 * guarda o segredo novo, criptografado, à espera do passo 2.
 *
 * O código de recuperação não é gasto aqui: quem desiste não perde um código. No fim, todos são trocados.
 */
export async function comecarTrocaDeAparelho(
  pessoa: Pessoa,
  /** O código de recuperação já no formato XXXXX-XXXXX (normalizarCodigoRecuperacao). */
  dados: { senha: string; codigo: string; tipo: "app" | "recuperacao" },
  { cabecalhos = new Headers(), agora = new Date(), enviar = enviarEmail }: Opcoes = {},
): Promise<ResultadoComecarTroca> {
  exigir(pessoa.quem, "editar", { tipo: "perfil_proprio", pessoaId: pessoa.id });

  const { password, secretConfig } = await auth().$context;
  const [hashConferido, segredoConferido] = [await hashAtual(banco(), pessoa.id), await segredoAtual(banco(), pessoa.id)];
  const conferida = await conferirNoLimite(
    pessoa.id,
    async () => {
      // Sempre os dois: parar na senha errada mostraria, pelo tempo, qual deles falhou.
      const senhaCerta = hashConferido !== null && (await password.verify({ hash: hashConferido, password: dados.senha }));
      const codigoCerto =
        dados.tipo === "recuperacao" ? await codigoDeRecuperacaoVale(pessoa.id, dados.codigo) : await conferirCodigoDoApp(pessoa.id, dados.codigo);
      return senhaCerta && codigoCerto;
    },
    { cabecalhos, agora, enviar },
  );
  if (conferida.tipo !== "certo") return conferida;

  // O mesmo tamanho e alfabeto do segredo que o plugin twoFactor cria no convite.
  const segredo = generateRandomString(32);
  const valor: ValorDoPedido = {
    segredo: await symmetricEncrypt({ key: secretConfig, data: segredo }),
    metodo: dados.tipo === "recuperacao" ? "codigo_recuperacao" : "aplicativo",
  };
  const expiraEm = new Date(agora.getTime() + MINUTOS_PARA_TROCAR * 60_000);
  const resultado = await banco().transaction(async (tx) => {
    if (!(await travarSeAindaPode(tx, pessoa))) return "sem_sessao" as const;
    // Trocados em outra aba enquanto esta conferia: a senha ou o código digitados já não valem.
    if ((await hashAtual(tx, pessoa.id)) !== hashConferido || (await segredoAtual(tx, pessoa.id)) !== segredoConferido) return "errado" as const;
    // Com a pessoa travada, só um pedido fica: a tabela não tem trava de unicidade no identificador.
    await apagarTrocaDeAparelho(tx, pessoa.id);
    await tx.insert(verificacao).values({ identificador: identificadorDe(pessoa), valor: JSON.stringify(valor), expiraEm });
    return "ok" as const;
  });
  if (resultado !== "ok") return { tipo: resultado };
  return { tipo: "ok", ...qrDoSegredo(segredo, pessoa.email), expiraEm };
}

/** Fechou a janela ou desistiu: o segredo novo é apagado na hora, sem esperar o prazo (E98). */
export async function cancelarTrocaDeAparelho(pessoa: Pessoa): Promise<void> {
  exigir(pessoa.quem, "editar", { tipo: "perfil_proprio", pessoaId: pessoa.id });
  await banco().delete(verificacao).where(eq(verificacao.identificador, identificadorDe(pessoa)));
}

export type ResultadoConcluirTroca =
  /** Os códigos de recuperação novos, que só existem aqui: mostre uma vez e esqueça. */
  | { tipo: "ok"; codigos: string[] }
  | RecusaDaTentativa
  /** O prazo acabou, ou a troca foi cancelada ou recomeçada: volta ao passo 1. */
  | { tipo: "pedido_vencido" }
  | { tipo: "sem_sessao" };

/**
 * Passo 2: o código certo do aparelho novo conclui a troca. Uma transação só, sem o adaptador do
 * Better Auth, que gravaria por fora dela: o segredo, os códigos novos, as sessões e a Atividade
 * mudam juntos, ou nada muda e o aparelho antigo continua valendo.
 */
export async function concluirTrocaDeAparelho(
  pessoa: Pessoa,
  dados: { codigo: string },
  {
    cabecalhos = new Headers(),
    agora = new Date(),
    enviar = enviarEmail,
    depois = (tarefa) => tarefa(),
  }: Opcoes & {
    /** Na tela, o after() do Next: a pessoa não espera o e-mail de uma troca que já foi gravada. */
    depois?: (tarefa: () => Promise<void>) => void | Promise<void>;
  } = {},
): Promise<ResultadoConcluirTroca> {
  exigir(pessoa.quem, "editar", { tipo: "perfil_proprio", pessoaId: pessoa.id });

  const [pedido] = await banco()
    .select({ id: verificacao.id, valor: verificacao.valor })
    .from(verificacao)
    .where(and(eq(verificacao.identificador, identificadorDe(pessoa)), gt(verificacao.expiraEm, agora)));
  if (!pedido) return { tipo: "pedido_vencido" };
  const { segredo, metodo } = JSON.parse(pedido.valor) as ValorDoPedido;

  const { secretConfig } = await auth().$context;
  const conferida = await conferirNoLimite(
    pessoa.id,
    async () => codigoConfere(await symmetricDecrypt({ key: secretConfig, data: segredo }), dados.codigo),
    { cabecalhos, agora, enviar },
  );
  if (conferida.tipo !== "certo") return conferida;

  const { lista, criptografados } = await criarCodigosRecuperacao();
  const resultado = await banco().transaction(async (tx) => {
    if (!(await travarSeAindaPode(tx, pessoa))) return "sem_sessao" as const;
    // Gasta o pedido: cancelado, recomeçado ou já concluído em outra aba, não vale mais.
    const gasto = await tx.delete(verificacao).where(eq(verificacao.id, pedido.id)).returning({ id: verificacao.id });
    if (gasto.length === 0) return "pedido_vencido" as const;

    const gravado = await tx
      .update(duasEtapas)
      .set({ segredo, codigosRecuperacao: criptografados, verificado: true, falhasSeguidas: 0, bloqueadoAte: null })
      .where(eq(duasEtapas.pessoaId, pessoa.id))
      .returning({ id: duasEtapas.id });
    if (gravado.length === 0) throw new Error("A pessoa tem as duas etapas ativas, mas não tem o registro delas.");
    // Provou a senha, o código atual e o novo: a contagem recomeça, como no login.
    await tx.update(pessoaEquipe).set({ tentativasErradas: 0 }).where(eq(pessoaEquipe.id, pessoa.id));
    await tx.delete(sessao).where(and(eq(sessao.pessoaId, pessoa.id), ne(sessao.id, pessoa.sessaoId)));
    await encerrarDesafios(tx, pessoa.id);
    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: pessoa.id },
      acao: "acesso.trocar_aparelho",
      area: "acesso",
      alvo: { tipo: "pessoa_equipe", id: pessoa.id, rotulo: pessoa.nome },
      detalhe: { metodo, navegador: cabecalhos.get("user-agent") ?? undefined },
    });
    return "ok" as const;
  });
  if (resultado !== "ok") return { tipo: resultado };

  await depois(() => avisarAparelhoTrocado(pessoa.email, { agora, navegador: cabecalhos.get("user-agent"), enviar }));
  return { tipo: "ok", codigos: lista };
}
