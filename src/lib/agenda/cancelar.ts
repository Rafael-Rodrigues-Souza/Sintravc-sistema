import { eq } from "drizzle-orm";
import { z } from "zod";

import { registrarAtividade } from "@/lib/atividade";
import { banco } from "@/lib/db";
import { agendamento } from "@/lib/db/schema";

import { ErroAgenda, motivoLimpo, type Deps } from "./agendar";
import { atendimentoParaAcao, contatoDaPessoa, detalheDoAtendimento, mensagemLimpa, rotuloDoAtendimento, type ContatoDaPessoa } from "./atendimento";
import { agoraDe } from "./contagens";

export const esquemaCancelar = z.object({ id: z.string(), motivo: z.string().max(2000), mensagem: z.string().max(5000).optional() });

/**
 * Cancela pela equipe (RN28, E68): só confirmado, com motivo. A mensagem pronta fica guardada e a tela mostra
 * Ligar e WhatsApp com o celular que volta aqui (a pessoa não entra no site, então não há e-mail).
 */
export async function cancelarAgendamento(entrada: z.infer<typeof esquemaCancelar>, deps: Deps): Promise<{ contato: ContatoDaPessoa | null }> {
  const pedido = esquemaCancelar.safeParse(entrada);
  if (!pedido.success) throw new ErroAgenda("dados", "Escreva o motivo do cancelamento.");
  const agora = agoraDe(deps);

  return banco().transaction(async (tx) => {
    const atendimento = await atendimentoParaAcao(tx, pedido.data.id, deps.quem, "cancelar");
    if (atendimento.linha.estado !== "confirmado") throw new ErroAgenda("estado", "Só dá para cancelar um atendimento confirmado.");
    const motivo = motivoLimpo(pedido.data.motivo, "Escreva o motivo do cancelamento");
    const mensagem = mensagemLimpa(pedido.data.mensagem);

    await tx
      .update(agendamento)
      .set({ estado: "cancelado", canceladoPorTipo: "equipe", canceladoPor: deps.quem.id, canceladoEm: agora, motivoCancelamento: motivo, mensagemPessoa: mensagem })
      .where(eq(agendamento.id, atendimento.linha.id));
    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: deps.quem.id },
      acao: "agendamento.cancelar",
      area: "agenda",
      alvo: { tipo: "agendamento", id: atendimento.linha.id, rotulo: rotuloDoAtendimento(atendimento) },
      detalhe: { ...detalheDoAtendimento(atendimento), cancelado_por_tipo: "equipe" },
      motivo,
    });
    return { contato: await contatoDaPessoa(tx, atendimento.pessoa.id) };
  });
}
