import { and, eq, ne } from "drizzle-orm";

import { registrarAtividade } from "@/lib/atividade";
import { banco, type Transacao } from "@/lib/db";
import { contaLogin, pessoaEquipe, sessao } from "@/lib/db/schema";
import { enviarEmail, type Enviar } from "@/lib/email";
import { lerParametro } from "@/lib/parametros";
import { exigir } from "@/lib/permissoes";

import { auth } from "./auth";
import { avisarSenhaAlterada } from "./avisos";
import { encerrarDesafios } from "./desafios";
import { vencerLinksDeSenha } from "./nova-senha";
import { validarSenhaDaEquipe, type RequisitoDaSenha } from "./senha";
import { gravarSenha, senhaJaUsada } from "./senha-anterior";
import type { PessoaLogada } from "./sessao-da-equipe";
import { conferirNoLimite, type RecusaDaTentativa } from "./tentativa-no-painel";

export type ResultadoAlterarSenha =
  | { tipo: "ok" }
  | RecusaDaTentativa
  | { tipo: "senha_fraca"; faltando: RequisitoDaSenha[] }
  | { tipo: "confirmacao_diferente" }
  | { tipo: "senha_repetida" }
  /** Desativada, ou com a sessão encerrada, no meio da troca. */
  | { tipo: "sem_sessao" };

/** O hash da senha de agora. Conferido de novo na transação: outra aba pode ter trocado a senha. */
export const hashAtual = async (db: Transacao | ReturnType<typeof banco>, pessoaId: string) => {
  const [conta] = await db
    .select({ senhaHash: contaLogin.senhaHash })
    .from(contaLogin)
    .where(and(eq(contaLogin.pessoaId, pessoaId), eq(contaLogin.provedor, "credential")));
  return conta?.senhaHash ?? null;
};

/**
 * Alterar senha pelo menu da conta (US45, RN47, RN48; E98). A pessoa vem da sessão, nunca da tela.
 *
 * A senha repetida só é conferida depois da senha atual: antes, a resposta “já foi usada” deixaria
 * adivinhar a senha atual sem gastar tentativa. Uma transação só: grava a senha, encerra as outras
 * sessões, os desafios, a troca de aparelho em andamento e o link de nova senha, e registra na Atividade.
 */
export async function alterarSenha(
  pessoa: Pick<PessoaLogada, "id" | "nome" | "email" | "quem" | "sessaoId">,
  dados: { atual: string; senha: string; confirmacao: string },
  {
    cabecalhos = new Headers(),
    agora = new Date(),
    enviar = enviarEmail,
    depois = (tarefa) => tarefa(),
  }: {
    cabecalhos?: Headers;
    agora?: Date;
    enviar?: Enviar;
    /** Na tela, o after() do Next: a pessoa não espera o e-mail de uma troca que já foi gravada. */
    depois?: (tarefa: () => Promise<void>) => void | Promise<void>;
  } = {},
): Promise<ResultadoAlterarSenha> {
  exigir(pessoa.quem, "editar", { tipo: "perfil_proprio", pessoaId: pessoa.id });

  const faltando = validarSenhaDaEquipe({
    senha: dados.senha,
    email: pessoa.email,
    nome: pessoa.nome,
    minimo: await lerParametro("equipe.senha_minimo_caracteres"),
  });
  if (faltando.length > 0) return { tipo: "senha_fraca", faltando };
  if (dados.senha !== dados.confirmacao) return { tipo: "confirmacao_diferente" };

  const { password } = await auth().$context;
  const hashConferido = await hashAtual(banco(), pessoa.id);
  const conferida = await conferirNoLimite(
    pessoa.id,
    async () => hashConferido !== null && (await password.verify({ hash: hashConferido, password: dados.atual })),
    { cabecalhos, agora, enviar },
  );
  if (conferida.tipo !== "certo") return conferida;
  if (await senhaJaUsada(pessoa.id, dados.senha)) return { tipo: "senha_repetida" };

  const senhaHash = await password.hash(dados.senha);
  const resultado = await banco().transaction(async (tx): Promise<"ok" | "errado" | "sem_sessao"> => {
    const [atual] = await tx.select({ situacao: pessoaEquipe.situacao }).from(pessoaEquipe).where(eq(pessoaEquipe.id, pessoa.id)).for("update");
    const [aberta] = await tx
      .select({ id: sessao.id })
      .from(sessao)
      .where(and(eq(sessao.id, pessoa.sessaoId), eq(sessao.pessoaId, pessoa.id)));
    if (atual?.situacao !== "ativa" || !aberta) return "sem_sessao";
    // Trocada em outra aba enquanto esta conferia: a senha digitada já não é a atual.
    if ((await hashAtual(tx, pessoa.id)) !== hashConferido) return "errado";

    await gravarSenha(tx, pessoa.id, senhaHash);
    await tx.delete(sessao).where(and(eq(sessao.pessoaId, pessoa.id), ne(sessao.id, pessoa.sessaoId)));
    await encerrarDesafios(tx, pessoa.id);
    await vencerLinksDeSenha(tx, pessoa.id, agora);
    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: pessoa.id },
      acao: "acesso.trocar_senha",
      area: "acesso",
      alvo: { tipo: "pessoa_equipe", id: pessoa.id, rotulo: pessoa.nome },
      detalhe: { origem: "menu da conta", navegador: cabecalhos.get("user-agent") ?? undefined },
    });
    return "ok";
  });
  if (resultado === "ok") {
    await depois(() => avisarSenhaAlterada(pessoa.email, { agora, navegador: cabecalhos.get("user-agent"), enviar }));
  }
  return { tipo: resultado };
}
