"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { sessaoDaEquipe } from "@/lib/acesso/sessao-da-equipe";
import { SemPermissao } from "@/lib/permissoes";
import { ErroServico } from "@/lib/servicos/regras";
import { salvarServico } from "@/lib/servicos/servicos";
import { revalidarSitePublico } from "@/lib/site/revalidar";

type Erro = { tipo: "erro"; mensagem: string; campo?: string };
export type Resposta<T = object> = ({ tipo: "ok" } & T) | Erro;

const CAMINHO = "/painel/servicos";
const SEM_PERMISSAO = "Você não pode mudar isso neste serviço. O que está travado é definido pelo Administrador geral.";
const FALHOU = "Não foi possível concluir agora. Tente de novo em alguns minutos.";
const PEDIDO_INVALIDO = "A tela mandou dados incompletos. Atualize a página e tente de novo.";

const numero = z.number().finite().nullable();
const esquemaCampos = z.object({
  nome: z.string().max(500),
  descricao: z.string().max(5000),
  icone: z.string().max(40),
  duracaoMin: numero,
  capacidade: numero,
  limiteMensal: numero,
  local: z.string().max(1000),
  abertoNoSite: z.boolean(),
  indisponivel: z.boolean(),
  responsaveisIds: z.array(z.uuid()).max(50),
  horarios: z.array(z.object({ diaSemana: z.number().int(), inicio: z.string().max(8), fim: z.string().max(8) })).max(70),
});
const esquemaSalvar = z.object({ id: z.uuid().optional(), campos: esquemaCampos });

/**
 * Cria ou altera um serviço (RF61, RF62, E66). A permissão de cada campo é conferida no servidor
 * (RNF01): o ATD responsável muda só duração, horários e local.
 */
export async function acaoSalvarServico(pedido: unknown): Promise<Resposta<{ id: string }>> {
  const lido = esquemaSalvar.safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  try {
    const { quem } = await sessaoDaEquipe();
    const { id } = await salvarServico(lido.data, { quem });
    // A lista do painel, a página Benefícios e a Home (Chamada para um serviço).
    revalidatePath(CAMINHO);
    revalidarSitePublico();
    return { tipo: "ok", id };
  } catch (erro) {
    if (erro instanceof ErroServico) return { tipo: "erro", mensagem: erro.message, campo: erro.campo };
    if (erro instanceof SemPermissao) return { tipo: "erro", mensagem: SEM_PERMISSAO };
    console.error("[servicos] Falha ao salvar o serviço.", erro);
    return { tipo: "erro", mensagem: FALHOU };
  }
}
