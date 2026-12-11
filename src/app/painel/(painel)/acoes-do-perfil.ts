"use server";

import { revalidatePath } from "next/cache";

import { sessaoDaEquipe } from "@/lib/acesso/sessao-da-equipe";
import { ErroPerfil, removerFoto, trocarNome } from "@/lib/perfil/gravar";
import { SemPermissao } from "@/lib/permissoes";

/**
 * Ações do menu da conta (US44, E78): a pessoa logada muda o próprio nome e remove a própria foto.
 * O id vem sempre da sessão, nunca da tela, e a lib confere de novo o `perfil_proprio` (RNF01).
 * O envio da foto fica na rota /api/equipe/foto, por causa do tamanho.
 */

export type RespostaDoPerfil = { ok: true } | { ok: false; erro: string; campo?: ErroPerfil["campo"] };

async function executar(fazer: (pessoa: Awaited<ReturnType<typeof sessaoDaEquipe>>) => Promise<unknown>): Promise<RespostaDoPerfil> {
  const pessoa = await sessaoDaEquipe();
  try {
    await fazer(pessoa);
    // O nome e a foto aparecem no layout de todas as telas do painel.
    revalidatePath("/painel", "layout");
    return { ok: true };
  } catch (erro) {
    if (erro instanceof ErroPerfil) return { ok: false, erro: erro.message, campo: erro.campo };
    if (erro instanceof SemPermissao) return { ok: false, erro: "Você só pode mudar o seu próprio perfil." };
    console.error("[perfil] Falha na ação do perfil.", erro);
    return { ok: false, erro: "Não conseguimos salvar agora. Nada foi alterado. Tente de novo em alguns minutos." };
  }
}

export async function acaoTrocarNome(nome: unknown): Promise<RespostaDoPerfil> {
  if (typeof nome !== "string") return { ok: false, erro: "Informe o seu nome.", campo: "nome" };
  return executar((pessoa) => trocarNome(pessoa.id, nome, { quem: pessoa.quem }));
}

export async function acaoRemoverFoto(): Promise<RespostaDoPerfil> {
  return executar((pessoa) => removerFoto(pessoa.id, { quem: pessoa.quem }));
}
