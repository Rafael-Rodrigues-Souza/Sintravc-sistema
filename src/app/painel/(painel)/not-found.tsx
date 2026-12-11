import { EstadoDaTela } from "@/components/painel/estado-da-tela";

/** 404 do painel (#63, E23): dentro do menu do painel, com o atalho para a Visão geral. */
export default function NaoEncontradaNoPainel() {
  return (
    <EstadoDaTela
      icone="/painel/icone-busca.svg"
      eyebrow="Erro 404"
      titulo="Página não encontrada"
      acao={{ rotulo: "Voltar para a Visão geral", href: "/painel" }}
    >
      O endereço pode ter mudado ou o conteúdo foi excluído. Use o menu ou volte para a Visão geral.
    </EstadoDaTela>
  );
}
