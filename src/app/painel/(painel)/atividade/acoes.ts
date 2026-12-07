"use server";

import { z } from "zod";

import { sessaoDaEquipe } from "@/lib/acesso/sessao-da-equipe";
import { hojeNaBahia } from "@/lib/agenda/regras";
import { lerRegistro, listarAtividade, type DetalheDoRegistro, type RegistroDaAtividade } from "@/lib/atividade/consulta";
import { lerFiltros, periodoDoPedido } from "@/lib/atividade/endereco";
import { SemPermissao } from "@/lib/permissoes";

type Resposta<T> = ({ tipo: "ok" } & T) | { tipo: "erro"; mensagem: string };

const FALHOU = "Não foi possível carregar agora. Tente de novo em alguns minutos.";
const SEM_PERMISSAO = "Você não tem acesso à Atividade.";

const falha = (erro: unknown): { tipo: "erro"; mensagem: string } => {
  if (erro instanceof SemPermissao) return { tipo: "erro", mensagem: SEM_PERMISSAO };
  console.error("[atividade]", erro);
  return { tipo: "erro", mensagem: FALHOU };
};

/**
 * O “Ver mais” (E73): a próxima página, com os filtros do endereço lidos de novo no servidor e o período que a
 * tela mostrou (o padrão não vai para o endereço; depois da meia-noite, o “hoje” do servidor já seria outro).
 */
export async function acaoVerMais(busca: unknown, periodo: unknown, depois: unknown): Promise<Resposta<{ registros: RegistroDaAtividade[]; depois: string | null }>> {
  const lido = z.object({ busca: z.record(z.string(), z.string()), depois: z.uuid() }).safeParse({ busca, depois });
  const periodoDaTela = periodoDoPedido(periodo);
  if (!lido.success || !periodoDaTela) return { tipo: "erro", mensagem: FALHOU };
  try {
    const { quem } = await sessaoDaEquipe();
    const filtros = { ...lerFiltros(lido.data.busca, hojeNaBahia(new Date())), periodo: periodoDaTela };
    return { tipo: "ok", ...(await listarAtividade(quem, filtros, { depois: lido.data.depois })) };
  } catch (erro) {
    return falha(erro);
  }
}

/** O detalhe de um registro. `registro: null` quando não existe ou é de uma área que a pessoa não vê (E73). */
export async function acaoRegistro(id: unknown): Promise<Resposta<{ registro: DetalheDoRegistro | null }>> {
  const lido = z.uuid().safeParse(id);
  if (!lido.success) return { tipo: "ok", registro: null };
  try {
    const { quem } = await sessaoDaEquipe();
    return { tipo: "ok", registro: await lerRegistro(quem, lido.data) };
  } catch (erro) {
    return falha(erro);
  }
}
