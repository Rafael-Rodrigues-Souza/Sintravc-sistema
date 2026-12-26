"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { alterarSenha } from "@/lib/acesso/alterar-senha";
import { sessaoDaEquipe } from "@/lib/acesso/sessao-da-equipe";
import type { RecusaDaTentativa } from "@/lib/acesso/tentativa-no-painel";
import { horaNaBahia } from "@/lib/datas";
import { lerParametro } from "@/lib/parametros";

/**
 * Segurança da própria conta, pelo menu da conta (US45, E98). A pessoa sai sempre da sessão, nunca da
 * tela. As senhas e os códigos vêm num FormData, que o log do `next dev` não abre.
 */

/** `campo`: o id do campo que recebe o foco. */
export type RespostaDaConta = { ok: true } | { ok: false; erro: string; campo?: "senha-atual" | "senha" | "confirmacao" };

const FALHOU = "Não conseguimos salvar agora. Nada foi alterado. Tente de novo em alguns minutos.";

/** A conta bloqueada ou a conexão no limite: a sessão continua aberta, mas a ação espera (E98). */
function textoDaEspera(recusa: Exclude<RecusaDaTentativa, { tipo: "errado" }>) {
  if (recusa.tipo === "bloqueada") {
    return `Houve muitas tentativas erradas. Tente de novo às ${horaNaBahia(recusa.ate)} (horário da Bahia).`;
  }
  return `Muitas tentativas erradas a partir desta conexão. Tente de novo em ${recusa.minutos} ${recusa.minutos === 1 ? "minuto" : "minutos"}.`;
}

export async function acaoAlterarSenha(formulario: FormData): Promise<RespostaDaConta> {
  const pessoa = await sessaoDaEquipe();
  const ler = (nome: string) => String(formulario.get(nome) ?? "");
  const dados = { atual: ler("atual"), senha: ler("senha"), confirmacao: ler("confirmacao") };
  if (!dados.atual) return { ok: false, erro: "Digite a sua senha atual.", campo: "senha-atual" };

  let resultado;
  try {
    resultado = await alterarSenha(pessoa, dados, { cabecalhos: await headers(), depois: after });
  } catch (erro) {
    console.error("[conta] Falha ao alterar a senha.", erro);
    return { ok: false, erro: FALHOU };
  }
  switch (resultado.tipo) {
    case "ok":
      return { ok: true };
    case "errado":
      return { ok: false, erro: "Senha atual incorreta. Confira e tente de novo.", campo: "senha-atual" };
    case "bloqueada":
    case "limite_ip":
      return { ok: false, erro: textoDaEspera(resultado) };
    case "senha_fraca":
      return { ok: false, erro: "A senha nova ainda não atende a todos os requisitos.", campo: "senha" };
    case "confirmacao_diferente":
      return { ok: false, erro: "As duas senhas não são iguais. Digite a mesma senha nos dois campos.", campo: "confirmacao" };
    case "senha_repetida": {
      const quantas = await lerParametro("equipe.senhas_anteriores_bloqueadas");
      return { ok: false, erro: `Esta senha já foi usada. Escolha uma diferente das ${quantas} últimas.`, campo: "senha" };
    }
    case "sem_sessao":
      redirect("/painel/entrar?motivo=expirada");
  }
}
