"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { DIGITOS_TOTP } from "@/lib/acesso/opcoes-totp";
import { confirmarReativacao } from "@/lib/acesso/reativar-duas-etapas";

import type { EstadoConcluir, EstadoDuasEtapas } from "../../convite/[token]/acoes";

/** Ativar as duas etapas de novo (E41). A sessão é conferida no servidor a cada passo. */
export async function acaoConfirmarReativacao(_anterior: EstadoDuasEtapas, formulario: FormData): Promise<EstadoDuasEtapas> {
  const codigo = String(formulario.get("codigo") ?? "").replace(/\D/g, "");
  if (codigo.length !== DIGITOS_TOTP) return { erro: `Digite os ${DIGITOS_TOTP} números que aparecem no aplicativo.` };

  const resultado = await confirmarReativacao({ codigo }, { cabecalhos: await headers() });
  switch (resultado.tipo) {
    case "ok":
      return { codigos: resultado.codigos };
    case "codigo_errado":
      return { erro: "Código incorreto. Confira se o relógio do celular está certo e digite o código que aparece agora." };
    case "sem_sessao":
      redirect("/painel/entrar");
  }
}

export async function acaoConcluirReativacao(_anterior: EstadoConcluir, formulario: FormData): Promise<EstadoConcluir> {
  if (formulario.get("guardei") !== "on") return { erro: "Confirme que guardou os códigos antes de entrar." };
  redirect("/painel");
}
