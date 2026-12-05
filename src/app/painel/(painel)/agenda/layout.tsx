import { headers } from "next/headers";
import { forbidden, notFound } from "next/navigation";

import { CABECALHO_CAMINHO, exigirArea } from "@/lib/acesso/sessao-da-equipe";
import { servicosQueBloqueia } from "@/lib/agenda/bloqueios";
import { conferirEscolhaDoRelatorio } from "@/lib/agenda/relatorio/dados";
import { buscaDosRelatorios, lerPedido } from "@/lib/agenda/relatorio/endereco";
import { hojeNaBahia } from "@/lib/agenda/regras";
import { pode } from "@/lib/permissoes";

import { AbasDaAgenda } from "./abas";

/**
 * Agendamentos (E67). Confere a permissão antes do loading.tsx: dentro do limite de carregamento a
 * resposta já começou (status 200) e o forbidden() não consegue mais responder 403.
 * Por isso a aba Relatórios (E69) também é conferida aqui, pelo endereço pedido: o Atendimento que digita
 * o endereço com o serviço de outro responsável recebe 403 (RN56). A página confere de novo.
 * O título e as abas ficam aqui; cada aba traz o seu conteúdo.
 */
export default async function LayoutAgenda({ children }: { children: React.ReactNode }) {
  const pessoa = await exigirArea("agenda");
  const verRelatorios = pode(pessoa.quem, "abrir", { tipo: "relatorio" });
  const busca = buscaDosRelatorios((await headers()).get(CABECALHO_CAMINHO) ?? "");
  if (busca) {
    if (!verRelatorios) forbidden();
    const conferencia = await conferirEscolhaDoRelatorio(pessoa.quem, lerPedido(busca, hojeNaBahia(new Date())).servico);
    if (conferencia === "negado") forbidden();
    if (conferencia === "nao_encontrado") notFound();
  }
  const bloqueia = (await servicosQueBloqueia({ quem: pessoa.quem })).length > 0;
  return (
    <div className="flex flex-1 flex-col gap-5 px-4 pt-5 pb-12 lg:gap-6 lg:px-10 lg:pt-8">
      <header className="flex flex-col gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="texto-titulo-card-grande text-texto-primario">Agendamentos</h1>
          <p className="hidden max-w-[720px] texto-corpo text-texto-secundario sm:block">
            A recepção e os responsáveis marcam aqui o atendimento de quem veio à sede ou ligou.
          </p>
        </div>
        <AbasDaAgenda verBloqueios={bloqueia} verRelatorios={verRelatorios} />
      </header>
      {children}
    </div>
  );
}
