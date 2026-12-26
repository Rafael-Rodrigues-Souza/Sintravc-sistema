"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { alterarSenha } from "@/lib/acesso/alterar-senha";
import { ERRO_CODIGO_DO_APP, lerCodigoDoApp, normalizarCodigoRecuperacao } from "@/lib/acesso/codigo-digitado";
import { qrEmDataUri } from "@/lib/acesso/duas-etapas";
import { sessaoDaEquipe } from "@/lib/acesso/sessao-da-equipe";
import type { RecusaDaTentativa } from "@/lib/acesso/tentativa-no-painel";
import { cancelarTrocaDeAparelho, comecarTrocaDeAparelho, concluirTrocaDeAparelho } from "@/lib/acesso/trocar-aparelho";
import { horaNaBahia } from "@/lib/datas";
import { erroSemValores } from "@/lib/erro-sem-valores";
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
    console.error("[conta] Falha ao alterar a senha.", erroSemValores(erro));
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

/** `campo`: o id do campo que recebe o foco. `codigo`: o erro é do código, ou também dele. */
export type RespostaDoComeco =
  | { ok: true; qrSvg: string; chave: string; valeAte: string }
  | { ok: false; erro: string; campo?: "troca-senha"; codigo?: boolean };

/** Trocar o aparelho, passo 1: a senha atual e um código. Devolve o QR code do aparelho novo (E98). */
export async function acaoComecarTroca(formulario: FormData): Promise<RespostaDoComeco> {
  const pessoa = await sessaoDaEquipe();
  const ler = (nome: string) => String(formulario.get(nome) ?? "");
  // O que falta preencher volta sem gastar tentativa.
  const senha = ler("atual");
  if (!senha) return { ok: false, erro: "Digite a sua senha atual.", campo: "troca-senha" };
  const tipo = ler("tipo") === "recuperacao" ? "recuperacao" : "app";
  let codigo;
  if (tipo === "recuperacao") {
    codigo = normalizarCodigoRecuperacao(ler("codigo"));
    if (!codigo) return { ok: false, erro: "Digite o código como está no papel: 10 letras e números, como ABCDE-23456.", codigo: true };
  } else {
    const lido = lerCodigoDoApp(ler("codigo"));
    if ("erro" in lido) return { ok: false, erro: lido.erro, codigo: true };
    codigo = lido.codigo;
  }

  let resultado;
  try {
    resultado = await comecarTrocaDeAparelho(pessoa, { senha, codigo, tipo }, { cabecalhos: await headers() });
    if (resultado.tipo === "ok") {
      return { ok: true, qrSvg: await qrEmDataUri(resultado.uri), chave: resultado.chave, valeAte: horaNaBahia(resultado.expiraEm) };
    }
  } catch (erro) {
    console.error("[conta] Falha ao começar a troca do aparelho.", erroSemValores(erro));
    return { ok: false, erro: FALHOU };
  }
  switch (resultado.tipo) {
    case "errado":
      return { ok: false, erro: "Senha ou código incorretos. Confira os dois e tente de novo.", campo: "troca-senha", codigo: true };
    case "bloqueada":
    case "limite_ip":
      return { ok: false, erro: textoDaEspera(resultado) };
    case "sem_sessao":
      redirect("/painel/entrar?motivo=expirada");
  }
}

export type RespostaDoFim = { ok: true; codigos: string[] } | { ok: false; erro: string; codigo?: boolean } | { ok: false; venceu: true };

/** Passo 2: o código do aparelho novo. Os códigos de recuperação vêm só nesta resposta. */
export async function acaoConcluirTroca(formulario: FormData): Promise<RespostaDoFim> {
  const pessoa = await sessaoDaEquipe();
  const lido = lerCodigoDoApp(String(formulario.get("codigo") ?? ""));
  if ("erro" in lido) return { ok: false, erro: lido.erro, codigo: true };

  let resultado;
  try {
    resultado = await concluirTrocaDeAparelho(pessoa, lido, { cabecalhos: await headers(), depois: after });
  } catch (erro) {
    console.error("[conta] Falha ao concluir a troca do aparelho.", erroSemValores(erro));
    return { ok: false, erro: FALHOU };
  }
  switch (resultado.tipo) {
    case "ok":
      return { ok: true, codigos: resultado.codigos };
    case "errado":
      return { ok: false, erro: ERRO_CODIGO_DO_APP, codigo: true };
    case "bloqueada":
    case "limite_ip":
      return { ok: false, erro: textoDaEspera(resultado) };
    case "pedido_vencido":
      return { ok: false, venceu: true };
    case "sem_sessao":
      redirect("/painel/entrar?motivo=expirada");
  }
}

/** Fechou a janela ou desistiu com o QR code na tela: o segredo é apagado na hora. */
export async function acaoCancelarTroca(): Promise<void> {
  await cancelarTrocaDeAparelho(await sessaoDaEquipe());
}
