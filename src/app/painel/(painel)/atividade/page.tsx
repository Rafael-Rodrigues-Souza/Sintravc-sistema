import type { Metadata } from "next";

import { exigirArea } from "@/lib/acesso/sessao-da-equipe";
import { hojeNaBahia } from "@/lib/agenda/regras";
import { listarAtividade, opcoesDosFiltros } from "@/lib/atividade/consulta";
import { lerFiltros } from "@/lib/atividade/endereco";
import { pode } from "@/lib/permissoes";

import { AreaAtividade } from "./area-atividade";

export const metadata: Metadata = { title: "Atividade" };

/**
 * Atividade (RF50, US31, RN18, E73; Figma 116:3074): a linha do tempo de tudo o que foi feito no painel, só
 * leitura. Os filtros vêm do endereço e o servidor aplica o escopo da pessoa: o ADM Comunicação vê só as
 * áreas que ele vê no painel; Exportar, só o Administrador geral.
 */
export default async function PaginaAtividade({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const pessoa = await exigirArea("atividade");
  const hoje = hojeNaBahia(new Date());
  const filtros = lerFiltros(await searchParams, hoje);
  const [pagina, opcoes] = await Promise.all([listarAtividade(pessoa.quem, filtros), opcoesDosFiltros(pessoa.quem, filtros)]);

  return <AreaAtividade filtros={filtros} hoje={hoje} opcoes={opcoes} inicial={pagina} podeExportar={pode(pessoa.quem, "exportar", { tipo: "atividade" })} />;
}
