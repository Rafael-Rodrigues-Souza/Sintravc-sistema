"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { sessaoDaEquipe } from "@/lib/acesso/sessao-da-equipe";
import { agendar, ErroAgenda, esquemaDoPedido } from "@/lib/agenda/agendar";
import { type AfetadoPeloBloqueio, bloquearHorario, esquemaBloqueio, PEDIDO_DE_BLOQUEIO_INVALIDO, previaDoBloqueio, removerBloqueio } from "@/lib/agenda/bloqueios";
import type { ContatoDaPessoa } from "@/lib/agenda/atendimento";
import { cancelarAgendamento, esquemaCancelar } from "@/lib/agenda/cancelar";
import type { UsoDaPessoa } from "@/lib/agenda/contagens";
import { esquemaFiltroAgenda } from "@/lib/agenda/filtro";
import { detalheDoAtendimento, suspensaoDaPessoa, type DetalheDoAtendimento } from "@/lib/agenda/historico";
import { horariosLivres, salvarFiltro } from "@/lib/agenda/leitura";
import { listarPendentes, type PendenteDaLista } from "@/lib/agenda/pendentes";
import { corrigirPresenca, esquemaCorrecao, esquemaPresenca, registrarPresenca } from "@/lib/agenda/presenca";
import { esquemaRemarcar, remarcarAgendamento } from "@/lib/agenda/remarcar";
import { buscarPessoas, salvarPessoa, type PessoaDaBusca } from "@/lib/pessoas-atendidas/pessoas";
import { ErroPessoaAtendida } from "@/lib/pessoas-atendidas/regras";
import { SemPermissao } from "@/lib/permissoes";

type Erro = { tipo: "erro"; mensagem: string; campo?: string };
export type Resposta<T = object> = ({ tipo: "ok" } & T) | Erro;

const CAMINHO = "/painel/agenda";
const FALHOU = "Não foi possível concluir agora. Tente de novo em alguns minutos.";
const PEDIDO_INVALIDO = "A tela mandou dados incompletos. Atualize a página e tente de novo.";
const SEM_PERMISSAO_AGENDA = "Você só marca atendimentos nos serviços em que é responsável. Nos outros, a agenda é só para consulta.";
const SEM_PERMISSAO_PESSOA = "Você não pode mudar o cadastro de pessoas atendidas.";

function falha(area: string, erro: unknown, semPermissao: string): Erro {
  if (erro instanceof SemPermissao) return { tipo: "erro", mensagem: semPermissao };
  console.error(`[agenda] Falha em ${area}.`, erro);
  return { tipo: "erro", mensagem: FALHOU };
}

// --- Agenda ---------------------------------------------------------------------------------

/** Guarda o filtro da agenda da pessoa (RN21). */
export async function acaoSalvarFiltro(pedido: unknown): Promise<Resposta> {
  const lido = esquemaFiltroAgenda.safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  try {
    const { quem } = await sessaoDaEquipe();
    await salvarFiltro(lido.data, { quem });
    revalidatePath(CAMINHO);
    return { tipo: "ok" };
  } catch (erro) {
    return falha("salvar o filtro", erro, SEM_PERMISSAO_AGENDA);
  }
}

const esquemaHorarios = z.object({
  servicoId: z.uuid(),
  dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  pessoaAtendidaId: z.uuid().nullable(),
});

/** Horários com lugar no serviço e dia, e o uso da pessoa escolhida (RN25, RN26). */
export async function acaoHorariosLivres(pedido: unknown): Promise<Resposta<{ horarios: { inicio: string; vagas: number }[]; uso: UsoDaPessoa | null }>> {
  const lido = esquemaHorarios.safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  try {
    const { quem } = await sessaoDaEquipe();
    return { tipo: "ok", ...(await horariosLivres(lido.data, { quem })) };
  } catch (erro) {
    return falha("ler os horários", erro, SEM_PERMISSAO_AGENDA);
  }
}

/**
 * Marca o atendimento (E67, RF59, RF60). Capacidade, 1 ativo, limite e exceção são conferidos no servidor,
 * na mesma transação. No limite, a resposta pede a exceção (`precisaExcecao`) para a tela abrir o motivo.
 */
export async function acaoAgendar(pedido: unknown): Promise<Resposta<{ id: string }> | (Erro & { codigo: string; precisaExcecao: boolean })> {
  const lido = esquemaDoPedido.safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  try {
    const { quem } = await sessaoDaEquipe();
    const { id } = await agendar(lido.data, { quem });
    revalidatePath(CAMINHO);
    return { tipo: "ok", id };
  } catch (erro) {
    if (erro instanceof ErroAgenda) return { tipo: "erro", mensagem: erro.message, codigo: erro.codigo, precisaExcecao: erro.precisaExcecao };
    return falha("marcar o atendimento", erro, SEM_PERMISSAO_AGENDA);
  }
}

// --- Dia a dia (E68) ---------------------------------------------------------------------------

const SEM_PERMISSAO_ATENDIMENTO = "Você só mexe nos atendimentos dos serviços em que é responsável.";

/** A resposta de uma ação do dia a dia: o erro traz o código, para a tela levar o foco ao campo certo. */
type RespostaDaAcao<T = object> = Resposta<T> | (Erro & { codigo: string });

/**
 * Roda uma ação da agenda: o ErroAgenda volta com o código; outro erro vira a mensagem de falha (ou a de sem
 * permissão). A sessão é lida antes, fora daqui, para o redirect do login não ser engolido.
 */
async function rodar<T extends object>(
  area: string,
  acao: () => Promise<T>,
  { semPermissao = SEM_PERMISSAO_ATENDIMENTO, revalidar = true }: { semPermissao?: string; revalidar?: boolean } = {},
): Promise<RespostaDaAcao<T>> {
  try {
    const r = await acao();
    if (revalidar) revalidatePath(CAMINHO, "layout");
    return { tipo: "ok", ...r };
  } catch (erro) {
    if (erro instanceof ErroAgenda) return { tipo: "erro", mensagem: erro.message, codigo: erro.codigo };
    return falha(area, erro, semPermissao);
  }
}

/** O detalhe do atendimento com o histórico (RF57, E68). `detalhe: null` quando não existe mais. */
export async function acaoDetalhe(id: unknown): Promise<Resposta<{ detalhe: DetalheDoAtendimento | null }>> {
  const lido = z.uuid().safeParse(id);
  if (!lido.success) return { tipo: "ok", detalhe: null };
  try {
    const { quem } = await sessaoDaEquipe();
    return { tipo: "ok", detalhe: await detalheDoAtendimento(lido.data, { quem }) };
  } catch (erro) {
    return falha("abrir o atendimento", erro, "Este atendimento é de um serviço de outra pessoa: a agenda dele é só para consulta.");
  }
}

/** Até quando a pessoa está suspensa por faltas, para o aviso em “Para quem” (E29, E68). */
export async function acaoSuspensaoDaPessoa(pessoaId: unknown): Promise<Resposta<{ suspensaAte: string | null }>> {
  const lido = z.uuid().safeParse(pessoaId);
  if (!lido.success) return { tipo: "ok", suspensaAte: null };
  const { quem } = await sessaoDaEquipe();
  try {
    return { tipo: "ok", suspensaAte: await suspensaoDaPessoa(lido.data, { quem }) };
  } catch (erro) {
    return falha("conferir a suspensão", erro, SEM_PERMISSAO_AGENDA);
  }
}

/** “Atendido · Faltou” (E18, E68). */
export async function acaoRegistrarPresenca(pedido: unknown): Promise<RespostaDaAcao<{ suspensaAte: string | null }>> {
  const lido = esquemaPresenca.safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  const { quem } = await sessaoDaEquipe();
  return rodar("registrar a presença", () => registrarPresenca(lido.data, { quem }));
}

/** Corrigir presença, com motivo (E68). */
export async function acaoCorrigirPresenca(pedido: unknown): Promise<RespostaDaAcao<{ suspensaAte: string | null }>> {
  const lido = esquemaCorrecao.safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  const { quem } = await sessaoDaEquipe();
  return rodar("corrigir a presença", () => corrigirPresenca(lido.data, { quem }));
}

/** Cancelar pela equipe, com motivo e a mensagem pronta (RN28, E68). */
export async function acaoCancelar(pedido: unknown): Promise<RespostaDaAcao<{ contato: ContatoDaPessoa | null }>> {
  const lido = esquemaCancelar.safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  const { quem } = await sessaoDaEquipe();
  return rodar("cancelar o atendimento", () => cancelarAgendamento(lido.data, { quem }));
}

/** Remarcar pela equipe, com motivo e a mensagem pronta (RN26, RN28, E68). */
export async function acaoRemarcar(pedido: unknown): Promise<RespostaDaAcao<{ contato: ContatoDaPessoa | null }>> {
  const lido = esquemaRemarcar.safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  const { quem } = await sessaoDaEquipe();
  return rodar("remarcar o atendimento", () => remarcarAgendamento(lido.data, { quem }));
}

/** Os atendimentos com presença pendente que a pessoa resolve (faixa da agenda, 244:37671). */
export async function acaoListarPendentes(): Promise<Resposta<{ pendentes: PendenteDaLista[] }>> {
  try {
    const { quem } = await sessaoDaEquipe();
    return { tipo: "ok", pendentes: await listarPendentes({ quem }) };
  } catch (erro) {
    return falha("listar as pendências", erro, SEM_PERMISSAO_ATENDIMENTO);
  }
}

// --- Bloqueios (E68) -----------------------------------------------------------------------------

const SEM_PERMISSAO_BLOQUEIO = "Você só bloqueia horários dos serviços em que é responsável.";

/** Quais atendimentos o bloqueio vai cancelar, antes de confirmar. */
export async function acaoPreviaBloqueio(pedido: unknown): Promise<RespostaDaAcao<{ afetados: AfetadoPeloBloqueio[] }>> {
  const lido = esquemaBloqueio.safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_DE_BLOQUEIO_INVALIDO, codigo: "dados" };
  const { quem } = await sessaoDaEquipe();
  return rodar("conferir o bloqueio", () => previaDoBloqueio(lido.data, { quem }), { semPermissao: SEM_PERMISSAO_BLOQUEIO, revalidar: false });
}

/** Bloqueia o horário e cancela os atendimentos da prévia, com o motivo (RN35). */
export async function acaoBloquear(pedido: unknown): Promise<RespostaDaAcao<{ id: string; cancelados: AfetadoPeloBloqueio[] }>> {
  const lido = esquemaBloqueio.safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_DE_BLOQUEIO_INVALIDO, codigo: "dados" };
  const { quem } = await sessaoDaEquipe();
  return rodar("bloquear o horário", () => bloquearHorario(lido.data, { quem }), { semPermissao: SEM_PERMISSAO_BLOQUEIO });
}

/** Remove o bloqueio: o horário volta a ficar livre (os cancelados não voltam). */
export async function acaoRemoverBloqueio(id: unknown): Promise<RespostaDaAcao> {
  const lido = z.uuid().safeParse(id);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  const { quem } = await sessaoDaEquipe();
  return rodar("remover o bloqueio", async () => (await removerBloqueio({ id: lido.data }, { quem }), {}), { semPermissao: SEM_PERMISSAO_BLOQUEIO });
}

// --- Pessoas atendidas -------------------------------------------------------------------------

/** Busca por nome, celular ou matrícula (E67). */
export async function acaoBuscarPessoas(termo: unknown): Promise<Resposta<{ pessoas: PessoaDaBusca[] }>> {
  const lido = z.string().max(120).safeParse(termo);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  try {
    const { quem } = await sessaoDaEquipe();
    return { tipo: "ok", pessoas: await buscarPessoas(lido.data, { quem }) };
  } catch (erro) {
    return falha("buscar pessoas", erro, SEM_PERMISSAO_PESSOA);
  }
}

const esquemaPessoa = z.object({
  id: z.uuid().optional(),
  campos: z.object({
    nome: z.string().max(500),
    celular: z.string().max(40),
    empresa: z.string().max(500),
    matricula: z.string().max(200),
    titularId: z.uuid().nullable(),
    parentesco: z.string().max(200),
  }),
});

/** Cadastra ou edita uma pessoa atendida (E67), com a Atividade na mesma transação. */
export async function acaoSalvarPessoa(pedido: unknown): Promise<Resposta<{ id: string }>> {
  const lido = esquemaPessoa.safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  try {
    const { quem } = await sessaoDaEquipe();
    const { id } = await salvarPessoa(lido.data, { quem });
    revalidatePath(CAMINHO, "layout");
    return { tipo: "ok", id };
  } catch (erro) {
    if (erro instanceof ErroPessoaAtendida) return { tipo: "erro", mensagem: erro.message, campo: erro.campo };
    return falha("salvar a pessoa", erro, SEM_PERMISSAO_PESSOA);
  }
}
