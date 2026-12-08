import { lt, sql } from "drizzle-orm";

import { registrarAtividade } from "@/lib/atividade";
import { banco } from "@/lib/db";
import { convite, notificacaoEquipe, registroAcesso, sessao, tokenSenha, verificacao } from "@/lib/db/schema";
import { lerParametro } from "@/lib/parametros";

export type ResultadoDaLimpeza = {
  notificacoes: number;
  registrosDeAcesso: number;
  tokensDeSenha: number;
  convites: number;
  verificacoes: number;
  sessoes: number;
};

/**
 * T10 (spec §6; E25, E76): apaga o que passou do prazo de guarda, numa transação só. Notificações
 * pelo `guarda.notificacoes_dias`, registros de acesso pelo `guarda.logs_acesso_meses` (meses de
 * calendário) e todo token vencido (link de nova senha, convite, verificação e sessão). Se apagou
 * algo, deixa as contagens na Atividade, sem dado pessoal.
 */
export async function limparDadosVencidos(agora = new Date()): Promise<ResultadoDaLimpeza> {
  const dias = await lerParametro("guarda.notificacoes_dias");
  const meses = await lerParametro("guarda.logs_acesso_meses");
  return banco().transaction(async (tx) => {
    const apagar = async (consulta: Promise<unknown[]>) => (await consulta).length;
    const resultado: ResultadoDaLimpeza = {
      notificacoes: await apagar(
        tx
          .delete(notificacaoEquipe)
          .where(lt(notificacaoEquipe.criadoEm, sql`${agora.toISOString()}::timestamptz - make_interval(days => ${dias})`))
          .returning({ id: notificacaoEquipe.id }),
      ),
      registrosDeAcesso: await apagar(
        tx
          .delete(registroAcesso)
          .where(lt(registroAcesso.quando, sql`${agora.toISOString()}::timestamptz - make_interval(months => ${meses})`))
          .returning({ id: registroAcesso.id }),
      ),
      tokensDeSenha: await apagar(tx.delete(tokenSenha).where(lt(tokenSenha.expiraEm, agora)).returning({ id: tokenSenha.id })),
      convites: await apagar(tx.delete(convite).where(lt(convite.expiraEm, agora)).returning({ id: convite.id })),
      verificacoes: await apagar(tx.delete(verificacao).where(lt(verificacao.expiraEm, agora)).returning({ id: verificacao.id })),
      sessoes: await apagar(tx.delete(sessao).where(lt(sessao.expiraEm, agora)).returning({ id: sessao.id })),
    };
    if (Object.values(resultado).some((n) => n > 0)) {
      await registrarAtividade(tx, {
        ator: { tipo: "sistema" },
        acao: "sistema.limpeza",
        area: "acesso",
        alvo: { tipo: "limpeza", id: agora.toISOString(), rotulo: "Limpeza automática" },
        detalhe: {
          notificacoes: resultado.notificacoes,
          registros_de_acesso: resultado.registrosDeAcesso,
          links_de_nova_senha: resultado.tokensDeSenha,
          convites: resultado.convites,
          verificacoes: resultado.verificacoes,
          sessoes: resultado.sessoes,
        },
      });
    }
    return resultado;
  });
}
