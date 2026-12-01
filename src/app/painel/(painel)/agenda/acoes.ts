"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { sessaoDaEquipe } from "@/lib/acesso/sessao-da-equipe";
import { agendar, ErroAgenda } from "@/lib/agenda/agendar";
import { horariosLivres, salvarFiltro, type UsoDaPessoa } from "@/lib/agenda/leitura";
import { ORIGENS_DA_EQUIPE } from "@/lib/agenda/regras";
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

const esquemaFiltro = z.union([z.literal("meus"), z.literal("todos"), z.uuid()]);

/** Guarda o filtro da agenda da pessoa (RN21). */
export async function acaoSalvarFiltro(pedido: unknown): Promise<Resposta> {
  const lido = esquemaFiltro.safeParse(pedido);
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

const esquemaAgendar = z.object({
  servicoId: z.uuid(),
  pessoaAtendidaId: z.uuid(),
  inicio: z.string().max(40),
  origem: z.enum(ORIGENS_DA_EQUIPE),
  excecao: z.object({ motivo: z.string().max(2000) }).optional(),
});

/**
 * Marca o atendimento (E67, RF59, RF60). Capacidade, 1 ativo, limite e exceção são conferidos no servidor,
 * na mesma transação. No limite, a resposta pede a exceção (`precisaExcecao`) para a tela abrir o motivo.
 */
export async function acaoAgendar(pedido: unknown): Promise<Resposta<{ id: string }> | (Erro & { codigo: string; precisaExcecao: boolean })> {
  const lido = esquemaAgendar.safeParse(pedido);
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
