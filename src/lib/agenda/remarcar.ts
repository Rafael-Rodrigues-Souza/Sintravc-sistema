import { asc, eq } from "drizzle-orm";
import { z } from "zod";

import { registrarAtividade } from "@/lib/atividade";
import { banco } from "@/lib/db";
import { agendamento, remarcacao, servico, servicoHorario } from "@/lib/db/schema";
import { bahiaEmCampos } from "@/lib/datas";
import { lerParametro } from "@/lib/parametros";
import { faixaDoBanco } from "@/lib/servicos/regras";

import { chaveDoBloqueio, ErroAgenda, motivoLimpo, recusarSeBloqueado, travar, travarCompartilhado, type Deps } from "./agendar";
import { atendimentoParaAcao, contatoDaPessoa, detalheDoAtendimento, mensagemLimpa, rotuloDoAtendimento, type ContatoDaPessoa } from "./atendimento";
import { agoraDe, ocupacaoDosHorarios } from "./contagens";
import { horariosDoDia } from "./regras";

export const esquemaRemarcar = z.object({
  id: z.uuid(),
  inicio: z.iso.datetime({ offset: true }),
  motivo: z.string().max(2000),
  mensagem: z.string().max(5000).optional(),
});

/**
 * Remarca pela equipe (RN26, RN28, E68): só confirmado, para um horário livre e futuro do mesmo serviço,
 * dentro da antecedência (RN24), com a capacidade conferida (RN36). Atualiza a mesma linha e grava a
 * `remarcacao`. Não é uso novo: não confere o limite do mês (nem o do mês novo), o 1 ativo nem a suspensão.
 *
 * Travas como em `agendar` (o serviço contra o bloqueio, compartilhado; pessoa e serviço; serviço e início novo)
 * e só então a linha (FOR UPDATE):
 * quem bloqueia horário trava o serviço e depois as linhas, então a linha nunca vem antes do serviço.
 */
export async function remarcarAgendamento(entrada: z.infer<typeof esquemaRemarcar>, deps: Deps): Promise<{ contato: ContatoDaPessoa | null }> {
  const pedido = esquemaRemarcar.safeParse(entrada);
  if (!pedido.success) throw new ErroAgenda("dados", "Escolha o novo dia e horário e escreva o motivo.");
  const inicio = new Date(pedido.data.inicio);
  const agora = agoraDe(deps);
  const antecedenciaDias = await lerParametro("agendamento.antecedencia_maxima_dias");

  return banco().transaction(async (tx) => {
    const [previa] = await tx
      .select({ servicoId: agendamento.servicoId, pessoaId: agendamento.pessoaAtendidaId })
      .from(agendamento)
      .where(eq(agendamento.id, pedido.data.id));
    if (!previa) throw new ErroAgenda("agendamento", "Este atendimento não existe mais. Atualize a página.");
    await travarCompartilhado(tx, chaveDoBloqueio(previa.servicoId));
    await travar(tx, `agenda-pessoa:${previa.pessoaId}:${previa.servicoId}`);
    await travar(tx, `agenda-horario:${previa.servicoId}:${inicio.toISOString()}`);

    const atendimento = await atendimentoParaAcao(tx, pedido.data.id, deps.quem, "remarcar");
    if (atendimento.linha.estado !== "confirmado") throw new ErroAgenda("estado", "Só dá para remarcar um atendimento confirmado.");
    const motivo = motivoLimpo(pedido.data.motivo, "Escreva o motivo da remarcação");
    const mensagem = mensagemLimpa(pedido.data.mensagem);

    const [doServico] = await tx.select().from(servico).where(eq(servico.id, atendimento.linha.servicoId)).for("share");
    if (doServico!.indisponivel) throw new ErroAgenda("indisponivel", `${doServico!.nome} está indisponível e não recebe agendamentos agora.`);
    const faixas = (await tx.select().from(servicoHorario).where(eq(servicoHorario.servicoId, doServico!.id)).orderBy(asc(servicoHorario.inicio))).map(faixaDoBanco);
    const grade = horariosDoDia({ faixas, duracaoMin: doServico!.duracaoMin, dia: bahiaEmCampos(inicio).data, agora, antecedenciaDias });
    const horario = grade.find((h) => h.inicio.getTime() === inicio.getTime());
    if (!horario || horario.inicio.getTime() === atendimento.linha.inicio.getTime()) throw new ErroAgenda("horario_invalido", "Este horário não está disponível. Escolha outro.");
    await recusarSeBloqueado(tx, doServico!.id, horario);
    const ocupados = (await ocupacaoDosHorarios(tx, doServico!.id, [horario.inicio])).get(horario.inicio.getTime()) ?? 0;
    if (ocupados >= doServico!.capacidade) throw new ErroAgenda("lotado", "Este horário acabou de lotar. Escolha outro.");

    await tx.update(agendamento).set({ inicio: horario.inicio, fim: horario.fim, mensagemPessoa: mensagem }).where(eq(agendamento.id, atendimento.linha.id));
    await tx.insert(remarcacao).values({ agendamentoId: atendimento.linha.id, inicioAnterior: atendimento.linha.inicio, inicioNovo: horario.inicio, porTipo: "equipe", porId: deps.quem.id, motivo });
    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: deps.quem.id },
      acao: "agendamento.remarcar",
      area: "agenda",
      alvo: { tipo: "agendamento", id: atendimento.linha.id, rotulo: rotuloDoAtendimento(atendimento) },
      detalhe: { ...detalheDoAtendimento(atendimento), de: atendimento.linha.inicio.toISOString(), para: horario.inicio.toISOString() },
      motivo,
    });
    return { contato: await contatoDaPessoa(tx, atendimento.pessoa.id) };
  });
}
