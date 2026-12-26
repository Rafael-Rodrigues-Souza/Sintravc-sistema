import type { Metadata } from "next";

import { ProvedorDaConta } from "@/components/painel/conta";
import { FaixaSemInternet } from "@/components/painel/faixa-sem-internet";
import { NavegacaoLateral } from "@/components/painel/navegacao-lateral";
import { BarraDeBaixo, ProvedorDoMais, TopoMobile } from "@/components/painel/navegacao-mobile";
import { BarraDoTopo, ProvedorDoTopo } from "@/components/painel/topo";
import { sessaoDaEquipe } from "@/lib/acesso/sessao-da-equipe";
import { lerParametro } from "@/lib/parametros";
import { pode } from "@/lib/permissoes";
import { itensDoMenu } from "@/lib/permissoes/menu";

import { acaoSair } from "../(acesso)/acoes";

export const metadata: Metadata = {
  title: { default: "Painel", template: "%s · Painel · SINTRAVC" },
  robots: { index: false, follow: false },
};

/**
 * Moldura do painel: só abre com sessão válida da equipe (E05). O menu sai de pode() (RN06): o mesmo
 * para o menu lateral (a partir de lg) e para o topo e a barra de baixo do celular (E49), que toda
 * rota do painel recebe daqui. O topo (busca Ctrl K e sino, E74) também.
 */
export default async function LayoutPainel({ children }: { children: React.ReactNode }) {
  const pessoa = await sessaoDaEquipe();
  const menu = {
    grupos: itensDoMenu(pessoa.quem),
    pessoa: { id: pessoa.id, nome: pessoa.nome, perfil: pessoa.perfil, foto: pessoa.foto },
    sair: acaoSair,
  };
  const criar = {
    podeCriarConteudo: pode(pessoa.quem, "criar", { tipo: "noticia" }),
    podeCriarDocumento: pode(pessoa.quem, "criar", { tipo: "documento" }),
  };

  const regrasDaSenha = {
    email: pessoa.email,
    minimo: await lerParametro("equipe.senha_minimo_caracteres"),
    ultimasSenhas: await lerParametro("equipe.senhas_anteriores_bloqueadas"),
  };

  return (
    <ProvedorDaConta pessoa={menu.pessoa} regrasDaSenha={regrasDaSenha} sair={menu.sair}>
      <ProvedorDoMais grupos={menu.grupos}>
        <ProvedorDoTopo areas={menu.grupos.flatMap((g) => g.itens)} podeVerAtividade={pode(pessoa.quem, "ver", { tipo: "atividade" })}>
          <div className="flex min-h-dvh flex-col bg-fundo-pagina lg:flex-row">
            <NavegacaoLateral grupos={menu.grupos} {...criar} />
            <TopoMobile />
            <main className="flex min-w-0 flex-1 flex-col">
              <BarraDoTopo />
              <FaixaSemInternet />
              {children}
            </main>
            <BarraDeBaixo grupos={menu.grupos} {...criar} />
          </div>
        </ProvedorDoTopo>
      </ProvedorDoMais>
    </ProvedorDaConta>
  );
}
