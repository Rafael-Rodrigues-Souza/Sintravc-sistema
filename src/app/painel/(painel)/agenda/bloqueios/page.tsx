import type { Metadata } from "next";
import { forbidden } from "next/navigation";

import { exigirArea } from "@/lib/acesso/sessao-da-equipe";
import { listarBloqueios, servicosQueBloqueia } from "@/lib/agenda/bloqueios";
import { hojeNaBahia } from "@/lib/agenda/regras";

import { AreaBloqueios } from "./area-bloqueios";

export const metadata: Metadata = { title: "Bloqueios" };

/**
 * A aba Bloqueios (E68, RN35): os bloqueios de hoje em diante e o “Bloquear horário”. Só para quem bloqueia em
 * algum serviço (ADM e ADM Atendimento em todos, o Atendimento nos seus). O Figma põe em Serviços e horários
 * (correcoes-figma, E68).
 */
export default async function PaginaBloqueios() {
  const pessoa = await exigirArea("agenda");
  const deps = { quem: pessoa.quem };
  const servicos = await servicosQueBloqueia(deps);
  if (servicos.length === 0) forbidden();
  const bloqueios = await listarBloqueios(deps);
  return <AreaBloqueios bloqueios={bloqueios} servicos={servicos} hoje={hojeNaBahia(new Date())} />;
}
