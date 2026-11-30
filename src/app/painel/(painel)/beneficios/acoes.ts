"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { sessaoDaEquipe } from "@/lib/acesso/sessao-da-equipe";
import { arquivarParceiro, excluirParceiro, restaurarParceiro, salvarParceiro, type ResultadoSalvar } from "@/lib/parceiros/parceiros";
import { ErroParceiro } from "@/lib/parceiros/regras";
import { SemPermissao, type QuemDaEquipe } from "@/lib/permissoes";
import { revalidarSitePublico } from "@/lib/site/revalidar";
import { filaDoSistema } from "@/lib/tarefas";

type Erro = { tipo: "erro"; mensagem: string; campo?: string };
export type Resposta<T = object> = ({ tipo: "ok" } & T) | Erro;

const CAMINHO = "/painel/beneficios";
const SEM_PERMISSAO = "Só o Administrador geral pode mexer nos parceiros.";
const FALHOU = "Não foi possível concluir agora. Tente de novo em alguns minutos.";
const PEDIDO_INVALIDO = "A tela mandou dados incompletos. Atualize a página e tente de novo.";

const texto = (max: number) => z.string().max(max);
const idOuVazio = z.union([z.uuid(), z.literal("")]);
const esquemaCampos = z.object({
  nome: texto(500),
  descricao: texto(2000),
  logoMidiaId: idOuVazio,
  categoriaId: idOuVazio,
  desconto: texto(10),
  descontoNaoDivulgado: z.boolean(),
  comoUsar: texto(5000),
  publico: texto(40),
  comecaEm: texto(10),
  validoAte: texto(10),
  enderecoOuSite: texto(1000),
});
const esquemaSalvar = z.object({ id: z.uuid().optional(), modo: z.enum(["rascunho", "publicar"]), campos: esquemaCampos });
const esquemaId = z.object({ id: z.uuid() });

function erroParaResposta(erro: unknown, contexto: string): Erro {
  if (erro instanceof ErroParceiro) return { tipo: "erro", mensagem: erro.message, campo: erro.campo };
  if (erro instanceof SemPermissao) return { tipo: "erro", mensagem: SEM_PERMISSAO };
  console.error(`[beneficios] Falha ao ${contexto}.`, erro);
  return { tipo: "erro", mensagem: FALHOU };
}

/** O que muda no site: a lista do painel, a página Benefícios e a Home (Chamada para um parceiro). */
function revalidar() {
  revalidatePath(CAMINHO);
  revalidarSitePublico();
}

/** Cria ou salva (RF47, E64). Permissão e regras conferidas no servidor (RNF01). */
export async function acaoSalvarParceiro(pedido: unknown): Promise<Resposta<ResultadoSalvar>> {
  const lido = esquemaSalvar.safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  try {
    const { quem } = await sessaoDaEquipe();
    const resultado = await salvarParceiro(lido.data, { quem, fila: await filaDoSistema() });
    revalidar();
    return { tipo: "ok", ...resultado };
  } catch (erro) {
    return erroParaResposta(erro, "salvar o parceiro");
  }
}

async function acaoDoMenu(pedido: unknown, contexto: string, fazer: (id: string, quem: QuemDaEquipe) => Promise<void>): Promise<Resposta> {
  const lido = esquemaId.safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  try {
    const { quem } = await sessaoDaEquipe();
    await fazer(lido.data.id, quem);
    revalidar();
    return { tipo: "ok" };
  } catch (erro) {
    return erroParaResposta(erro, contexto);
  }
}

/** “Arquivar”: a confirmação já foi feita na tela. */
export async function acaoArquivarParceiro(pedido: unknown): Promise<Resposta> {
  return acaoDoMenu(pedido, "arquivar o parceiro", (id, quem) => arquivarParceiro({ id }, { quem }));
}

/** “Restaurar como rascunho”. */
export async function acaoRestaurarParceiro(pedido: unknown): Promise<Resposta> {
  return acaoDoMenu(pedido, "restaurar o parceiro", (id, quem) => restaurarParceiro({ id }, { quem }));
}

/** “Excluir” o rascunho que nunca foi ao site: a confirmação já foi feita na tela. */
export async function acaoExcluirParceiro(pedido: unknown): Promise<Resposta> {
  return acaoDoMenu(pedido, "excluir o parceiro", (id, quem) => excluirParceiro({ id }, { quem }));
}
