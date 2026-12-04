import type { Metadata } from "next";
import { forbidden, notFound } from "next/navigation";

import { exigirArea } from "@/lib/acesso/sessao-da-equipe";
import { relatorioDeAtendimento, ServicoNaoEncontrado, type TelaDoRelatorio } from "@/lib/agenda/relatorio/dados";
import { lerPedido } from "@/lib/agenda/relatorio/endereco";
import { hojeNaBahia } from "@/lib/agenda/regras";
import { pode, SemPermissao } from "@/lib/permissoes";

import { AreaRelatorios } from "./area-relatorios";

export const metadata: Metadata = { title: "Relatórios" };

/**
 * Relatórios de atendimento (E69, RF65, RN38; Figma 216:34990 e 218:35163, mobile 245:37279). O período, o
 * serviço, a lista e a página vêm do endereço. O servidor confere os serviços do relatório: o Atendimento vê
 * só os seus (RN56). O layout da Agenda já negou com 403 quem digitou o serviço de outro; aqui a página
 * confere de novo, para a troca feita dentro da tela.
 */
export default async function PaginaRelatorios({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const pessoa = await exigirArea("agenda");
  if (!pode(pessoa.quem, "abrir", { tipo: "relatorio" })) forbidden();
  const agora = new Date();
  const pedido = lerPedido(await searchParams, hojeNaBahia(agora));

  let tela: TelaDoRelatorio | "negado" | "nao_encontrado";
  try {
    tela = await relatorioDeAtendimento(pedido, { quem: pessoa.quem, agora: () => agora });
  } catch (erro) {
    if (erro instanceof SemPermissao) tela = "negado";
    else if (erro instanceof ServicoNaoEncontrado) tela = "nao_encontrado";
    else throw erro;
  }
  if (tela === "negado") forbidden();
  if (tela === "nao_encontrado") notFound();

  return <AreaRelatorios tela={tela} ehAtendimento={pessoa.quem.perfil === "ATD"} />;
}
