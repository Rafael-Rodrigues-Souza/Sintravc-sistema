import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { MolduraAcesso } from "@/components/painel/moldura-acesso";
import { qrEmDataUri } from "@/lib/acesso/duas-etapas";
import { etapaDaReativacao } from "@/lib/acesso/reativar-duas-etapas";

import { AtivarDuasEtapas } from "../../convite/[token]/ativar-duas-etapas";
import { acaoConcluirReativacao, acaoConfirmarReativacao } from "./acoes";

export const metadata: Metadata = { title: "Ative as duas etapas", robots: { index: false, follow: false } };

/**
 * Depois de o ADM redefinir as duas etapas (E41, CA-US43.1), a pessoa entra com e-mail e senha e
 * cai aqui: QR novo, primeiro código e códigos de recuperação novos, com as telas do convite.
 */
export default async function PaginaAtivarDuasEtapas() {
  const etapa = await etapaDaReativacao(new Headers(await headers()));
  if (etapa.tipo === "sem_sessao") redirect("/painel/entrar");

  return (
    <MolduraAcesso>
      <AtivarDuasEtapas
        eyebrow="Verificação em duas etapas redefinida"
        chave={etapa.chave}
        qrSvg={await qrEmDataUri(etapa.uri)}
        confirmar={acaoConfirmarReativacao}
        concluir={acaoConcluirReativacao}
      />
    </MolduraAcesso>
  );
}
