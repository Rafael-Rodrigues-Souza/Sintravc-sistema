"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { sessaoDaEquipe } from "@/lib/acesso/sessao-da-equipe";
import { criarCategoria, editarCategoria, ErroCategoria, excluirCategoria, moverCategoria } from "@/lib/categorias";
import { ErroConfigSite, gravarConfigSite } from "@/lib/config-site/gravar";
import { SemPermissao, type QuemDaEquipe } from "@/lib/permissoes";
import { revalidarSitePublico } from "@/lib/site/revalidar";

type Erro = { tipo: "erro"; mensagem: string; campo?: string; emUso?: boolean };
export type Resposta = { tipo: "ok" } | Erro;

const SEM_PERMISSAO = "Só o Administrador geral e o ADM Comunicação mexem nas Configurações.";
const FALHOU = "Não foi possível concluir agora. Tente de novo em alguns minutos.";
const PEDIDO_INVALIDO = "A tela mandou dados incompletos. Atualize a página e tente de novo.";

function erroParaResposta(erro: unknown, contexto: string): Erro {
  if (erro instanceof ErroCategoria) return { tipo: "erro", mensagem: erro.message, campo: erro.campo, emUso: erro.codigo === "em_uso" };
  if (erro instanceof ErroConfigSite) return { tipo: "erro", mensagem: erro.message, campo: erro.campo };
  if (erro instanceof SemPermissao) return { tipo: "erro", mensagem: SEM_PERMISSAO };
  console.error(`[configuracoes] Falha ao ${contexto}.`, erro);
  return { tipo: "erro", mensagem: FALHOU };
}

/** Categorias e dados do site aparecem no site inteiro (filtros, selos, contato, rodapé). */
function revalidar() {
  revalidatePath("/painel/configuracoes");
  revalidarSitePublico();
}

async function executar(contexto: string, fazer: (quem: QuemDaEquipe) => Promise<unknown>): Promise<Resposta> {
  try {
    const { quem } = await sessaoDaEquipe();
    await fazer(quem);
    revalidar();
    return { tipo: "ok" };
  } catch (erro) {
    return erroParaResposta(erro, contexto);
  }
}

const esquemaCampos = z.object({ nome: z.string().max(200), cor: z.string().max(40), escopos: z.array(z.string().max(40)).max(10) });
const esquemaId = z.object({ id: z.uuid() });

/** Permissão e regras no servidor (RNF01): `criarCategoria` e as outras chamam `exigir`. */
export async function acaoSalvarCategoria(pedido: unknown): Promise<Resposta> {
  const lido = esquemaCampos.extend({ id: z.uuid().optional() }).safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  const { id, ...campos } = lido.data;
  return executar("salvar a categoria", (quem) => (id ? editarCategoria({ id, ...campos }, { quem }) : criarCategoria(campos, { quem })));
}

export async function acaoMoverCategoria(pedido: unknown): Promise<Resposta> {
  const lido = esquemaId.extend({ direcao: z.enum(["subir", "descer"]) }).safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  return executar("mudar a ordem", (quem) => moverCategoria(lido.data, { quem }));
}

export async function acaoExcluirCategoria(pedido: unknown): Promise<Resposta> {
  const lido = esquemaId.safeParse(pedido);
  if (!lido.success) return { tipo: "erro", mensagem: PEDIDO_INVALIDO };
  return executar("excluir a categoria", (quem) => excluirCategoria(lido.data, { quem }));
}

/** O formato é conferido por `gravarConfigSite`, com o esquema da ConfigSite. */
export async function acaoGravarConfigSite(pedido: unknown): Promise<Resposta> {
  return executar("salvar os dados do site", (quem) => gravarConfigSite(pedido, { quem }));
}
