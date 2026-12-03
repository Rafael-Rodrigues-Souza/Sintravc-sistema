import type { Metadata } from "next";
import { forbidden } from "next/navigation";

import { exigirArea } from "@/lib/acesso/sessao-da-equipe";
import { marcaEmAlgumServico } from "@/lib/agenda/leitura";
import { buscarPessoas } from "@/lib/pessoas-atendidas/pessoas";
import { pode } from "@/lib/permissoes";

import { AreaPessoas } from "./area-pessoas";

export const metadata: Metadata = { title: "Pessoas atendidas" };

/** O termo vai para o banco escapado; o teto é só para não aceitar um endereço enorme. */
const BUSCA_MAXIMA = 120;

/**
 * A aba Pessoas atendidas (E67): o cadastro local de quem é atendido, sem CPF. Busca por nome, celular ou
 * matrícula (`?busca=`), cadastra, edita e acrescenta dependentes; “Agendar” abre o Novo agendamento já
 * com a pessoa. Sem frame no Figma: tabela no computador e cartões no celular (E50).
 */
export default async function PaginaPessoasAtendidas({ searchParams }: { searchParams: Promise<{ busca?: string }> }) {
  const pessoa = await exigirArea("agenda");
  if (!pode(pessoa.quem, "ver", { tipo: "pessoa_atendida" })) forbidden();
  const busca = ((await searchParams).busca ?? "").slice(0, BUSCA_MAXIMA);
  const deps = { quem: pessoa.quem };
  const [pessoas, podeAgendar] = await Promise.all([buscarPessoas(busca, deps), marcaEmAlgumServico(deps)]);

  return (
    <AreaPessoas
      busca={busca}
      pessoas={pessoas}
      podeCadastrar={pode(pessoa.quem, "cadastrar", { tipo: "pessoa_atendida" })}
      podeEditar={pode(pessoa.quem, "editar", { tipo: "pessoa_atendida" })}
      podeAgendar={podeAgendar}
    />
  );
}
