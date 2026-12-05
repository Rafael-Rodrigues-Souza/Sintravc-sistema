import { headers } from "next/headers";

import { EstadoDaTela } from "@/components/painel/estado-da-tela";
import { CABECALHO_CAMINHO, sessaoDaEquipe } from "@/lib/acesso/sessao-da-equipe";
import { buscaDosRelatorios, CAMINHO_DOS_RELATORIOS } from "@/lib/agenda/relatorio/endereco";
import { NOME_DO_PERFIL } from "@/lib/permissoes";
import { areaDoCaminho } from "@/lib/permissoes/menu";


/** Sem permissão (403), N1 (Figma 293:42423). Vem de exigirArea() → forbidden(). */
export default async function SemPermissao() {
  const pessoa = await sessaoDaEquipe();
  const caminho = (await headers()).get(CABECALHO_CAMINHO) ?? "";
  const area = areaDoCaminho(caminho);
  // A aba Relatórios (E69): quem chega aqui abre a Agenda, mas pediu o relatório de um serviço que não é seu (RN56).
  const relatorio = buscaDosRelatorios(caminho) !== null && pessoa.perfil === "ATD";

  return (
    <EstadoDaTela
      icone="/painel/estado-cadeado.svg"
      eyebrow="Erro 403 · Sem permissão"
      titulo="Você não tem acesso a esta área"
      acao={relatorio ? { rotulo: "Voltar para Relatórios", href: CAMINHO_DOS_RELATORIOS } : { rotulo: "Voltar para a Visão geral", href: "/painel" }}
    >
      {relatorio ? (
        <>O Atendimento vê só os relatórios dos serviços pelos quais é responsável. Escolha um dos seus serviços em Relatórios.</>
      ) : (
        <>
          Seu perfil ({NOME_DO_PERFIL[pessoa.perfil]}) não abre {area?.rotulo ?? "esta área"}. Se você precisa dessa área, peça
          a um Administrador geral.
        </>
      )}
    </EstadoDaTela>
  );
}
