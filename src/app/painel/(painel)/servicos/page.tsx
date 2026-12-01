import type { Metadata } from "next";

import { exigirArea } from "@/lib/acesso/sessao-da-equipe";
import { pode } from "@/lib/permissoes";
import { listarServicos, responsaveisPossiveis } from "@/lib/servicos/servicos";

import { AreaServicos } from "./area-servicos";

export const metadata: Metadata = { title: "Serviços" };

/**
 * Serviços do sindicato (RF61, RF62, E66; Figma 200:30880 ADM, 191:25671 ATD, 245:37404 mobile e os
 * painéis 191:26080 e 193:29116). Na Fase 1, só a lista e o cadastro: bloqueios e feriados ficam para
 * a #83 e as regras para a #20. O que cada pessoa pode mudar vem de pode() (o servidor confere de novo).
 */
export default async function PaginaServicos() {
  const pessoa = await exigirArea("servicos");
  const deps = { quem: pessoa.quem };
  const [servicos, responsaveis] = await Promise.all([listarServicos(deps), responsaveisPossiveis(deps)]);
  return (
    <AreaServicos
      servicos={servicos}
      responsaveis={responsaveis}
      pessoaId={pessoa.quem.id}
      podeCriar={pode(pessoa.quem, "criar", { tipo: "servico", responsaveisIds: [] })}
    />
  );
}
