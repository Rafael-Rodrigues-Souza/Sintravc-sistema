import { registrarAtividade } from "@/lib/atividade";
import type { Transacao } from "@/lib/db";
import { registroAcesso } from "@/lib/db/schema";

import { ipDaRequisicao } from "./ip";

/**
 * Registra que a pessoa entrou no painel: “entrou no painel” na Atividade e o registro de acesso do
 * Marco Civil, art. 15 (E76, E90). Todo caminho que abre o painel chama esta função dentro da própria
 * transação: o login, a reativação das duas etapas e o aceite do convite. Sem IP, entra mesmo assim.
 */
export async function registrarEntrada(
  tx: Transacao,
  pessoa: { id: string; nome: string },
  { cabecalhos, agora, detalhe }: { cabecalhos: Headers; agora: Date; detalhe: Record<string, unknown> },
): Promise<void> {
  const navegador = cabecalhos.get("user-agent");
  await registrarAtividade(tx, {
    ator: { tipo: "pessoa", id: pessoa.id },
    acao: "acesso.entrar",
    area: "acesso",
    alvo: { tipo: "pessoa_equipe", id: pessoa.id, rotulo: pessoa.nome },
    detalhe: { ...detalhe, navegador: navegador ?? undefined },
  });
  await tx.insert(registroAcesso).values({ pessoaId: pessoa.id, ip: ipDaRequisicao(cabecalhos), navegador, quando: agora });
}
