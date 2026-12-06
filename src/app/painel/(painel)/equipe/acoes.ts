"use server";

import { revalidatePath } from "next/cache";

import { sessaoDaEquipe } from "@/lib/acesso/sessao-da-equipe";
import { convidarPessoa, ErroConvite, reenviarConvite, type CampoDoConvite, type PedidoDeConvite } from "@/lib/equipe/convite";
import {
  cancelarConvite,
  desativarAcesso,
  editarAcesso,
  enviarLinkDeNovaSenha,
  ErroEquipe,
  reativarAcesso,
  redefinirDuasEtapas,
} from "@/lib/equipe/gestao";
import { lerEnvSite } from "@/lib/env";
import { pode, type Perfil } from "@/lib/permissoes";

export type EstadoConvidar = {
  /** Mensagem por campo do formulário. */
  erros?: Partial<Record<CampoDoConvite, string>>;
  /** Falha que não é de um campo (sem permissão, e-mail que não saiu). */
  erro?: string;
  /** Convite enviado: o modal fecha e mostra o aviso. */
  enviadoPara?: string;
  /** O que a pessoa digitou, para não perder num erro. */
  valores?: PedidoDeConvite;
};

/** Convidar pessoa (RF51, RN46). A permissão é conferida aqui, no servidor (RNF01). */
export async function acaoConvidar(_anterior: EstadoConvidar, formulario: FormData): Promise<EstadoConvidar> {
  const valores: PedidoDeConvite = {
    nome: String(formulario.get("nome") ?? ""),
    email: String(formulario.get("email") ?? ""),
    perfil: String(formulario.get("perfil") ?? ""),
  };

  const pessoa = await sessaoDaEquipe();
  if (!pode(pessoa.quem, "convidar", { tipo: "equipe" })) {
    return { erro: "Só o administrador geral convida pessoas para a equipe.", valores };
  }

  try {
    await convidarPessoa(valores, { quem: { id: pessoa.id, nome: pessoa.nome }, urlSite: lerEnvSite().URL_SITE });
  } catch (erro) {
    if (erro instanceof ErroConvite) {
      return erro.campo === "geral" ? { erro: erro.message, valores } : { erros: { [erro.campo]: erro.message }, valores };
    }
    console.error("Falha ao enviar o convite.", erro);
    return {
      erro: "Não conseguimos enviar o e-mail do convite agora. Nada foi gravado. Tente de novo em alguns minutos.",
      valores,
    };
  }

  revalidatePath("/painel/equipe");
  return { enviadoPara: valores.email.trim() };
}

// --- Ações da pessoa (RF76, E41) -------------------------------------------------

/** Resposta das ações do menu da pessoa. `erro` vai para a tela; `campo` diz onde mostrar. */
export type RespostaEquipe = { ok?: true; erro?: string; campo?: string; servicosRemovidos?: string[] };

type AcaoDaEquipe = "convidar" | "editar" | "nova_senha" | "redefinir_duas_etapas" | "desativar" | "reativar";

/**
 * Confere a sessão e a permissão no servidor (RNF01) antes de cada ação, converte os erros
 * esperados em mensagem e atualiza a lista. Recusar a ação sobre si mesmo fica nas funções.
 */
async function executar(
  acao: AcaoDaEquipe,
  fazer: (quem: { id: string; nome: string; perfil: Perfil }) => Promise<{ servicosRemovidos?: string[] } | void>,
): Promise<RespostaEquipe> {
  const pessoa = await sessaoDaEquipe();
  if (!pode(pessoa.quem, acao, { tipo: "equipe" })) return { erro: "Só o administrador geral gerencia a equipe." };
  try {
    const resultado = await fazer({ id: pessoa.id, nome: pessoa.nome, perfil: pessoa.perfil });
    revalidatePath("/painel/equipe");
    return { ok: true, ...(resultado && { servicosRemovidos: resultado.servicosRemovidos }) };
  } catch (erro) {
    if (erro instanceof ErroEquipe) return { erro: erro.message, campo: erro.campo };
    if (erro instanceof ErroConvite) return { erro: erro.message };
    console.error(`Falha na ação ${acao} da equipe.`, erro);
    return { erro: "Não conseguimos concluir agora. Nada foi alterado. Tente de novo em alguns minutos." };
  }
}

export async function acaoEditarAcesso(pessoaId: string, dados: { nome: string; perfil: string }) {
  return executar("editar", (quem) => editarAcesso(pessoaId, dados, { quem }));
}

export async function acaoDesativarAcesso(pessoaId: string, motivo: string) {
  return executar("desativar", (quem) => desativarAcesso(pessoaId, { motivo }, { quem }));
}

export async function acaoReativarAcesso(pessoaId: string) {
  return executar("reativar", (quem) => reativarAcesso(pessoaId, { quem }));
}

export async function acaoRedefinirDuasEtapas(pessoaId: string, motivo: string) {
  return executar("redefinir_duas_etapas", (quem) =>
    redefinirDuasEtapas(pessoaId, { motivo }, { quem, urlSite: lerEnvSite().URL_SITE }),
  );
}

export async function acaoEnviarLinkDeSenha(pessoaId: string) {
  return executar("nova_senha", (quem) => enviarLinkDeNovaSenha(pessoaId, { quem, urlSite: lerEnvSite().URL_SITE }));
}

export async function acaoReenviarConvite(pessoaId: string) {
  return executar("convidar", async (quem) => {
    if (quem.id === pessoaId) throw new ErroEquipe("Você não pode fazer esta ação no seu próprio acesso.");
    await reenviarConvite(pessoaId, { quem, urlSite: lerEnvSite().URL_SITE });
  });
}

export async function acaoCancelarConvite(pessoaId: string) {
  return executar("convidar", (quem) => cancelarConvite(pessoaId, { quem }));
}
