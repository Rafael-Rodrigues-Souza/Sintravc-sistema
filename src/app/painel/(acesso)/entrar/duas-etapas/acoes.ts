"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { ERRO_CODIGO_DO_APP, lerCodigoDoApp } from "@/lib/acesso/codigo-digitado";
import { confirmarReativacao } from "@/lib/acesso/reativar-duas-etapas";
import { horaNaBahia } from "@/lib/datas";

import type { EstadoConcluir, EstadoDuasEtapas } from "../../convite/[token]/acoes";

/** Ativar as duas etapas de novo (E41). A sessão é conferida no servidor a cada passo. */
export async function acaoConfirmarReativacao(_anterior: EstadoDuasEtapas, formulario: FormData): Promise<EstadoDuasEtapas> {
  const lido = lerCodigoDoApp(String(formulario.get("codigo") ?? ""));
  if ("erro" in lido) return lido;

  const resultado = await confirmarReativacao({ codigo: lido.codigo }, { cabecalhos: await headers() });
  switch (resultado.tipo) {
    case "ok":
      return { codigos: resultado.codigos };
    case "codigo_errado":
      return { erro: ERRO_CODIGO_DO_APP };
    case "bloqueada":
      return { erro: `Houve muitas tentativas erradas. Tente de novo às ${horaNaBahia(resultado.ate)} (horário da Bahia).` };
    case "sem_sessao":
      redirect("/painel/entrar");
  }
}

export async function acaoConcluirReativacao(_anterior: EstadoConcluir, formulario: FormData): Promise<EstadoConcluir> {
  if (formulario.get("guardei") !== "on") return { erro: "Confirme que guardou os códigos antes de entrar." };
  redirect("/painel");
}
