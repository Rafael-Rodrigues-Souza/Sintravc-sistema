"use client";

import { ChevronsUpDown, KeyRound, LogOut, Smartphone, UserPen } from "lucide-react";
import { usePathname } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import { createContext, useCallback, useContext, useRef, useState } from "react";

import { AlterarSenha, type RegrasDaSenha } from "@/components/painel/alterar-senha";
import { AvatarDaPessoa, CartaoDaPessoa, type PessoaDaConta } from "@/components/painel/avatar-da-pessoa";
import { EditarPerfil } from "@/components/painel/editar-perfil";
import { useFecharQuandoSumir } from "@/components/painel/use-fechar-quando-sumir";
import { TemaNoMenu } from "@/components/painel/tema-no-menu";
import { TrocarAparelho } from "@/components/painel/trocar-aparelho";
import { useTelaGrande } from "@/components/painel/use-tela-grande";
import { AlternarTemaSite } from "@/components/site/alternar-tema-site";
import { Drawer, DrawerBody, DrawerContent, DrawerHeader } from "@/components/ui/drawer";
import { armazemDoNavegador, limparAoSair } from "@/lib/conteudos/fila-rascunho";
import { NOME_DO_PERFIL } from "@/lib/permissoes";

/**
 * Menu da conta (US44, E78): o avatar abre Editar perfil, Alterar senha, Trocar o aparelho das duas etapas (E98), Tema e Sair. No computador, um menu pequeno
 * que sobe do cartão do pé do menu lateral; no celular e no tablet em pé, a folha “Sua conta”, aberta
 * pelo avatar do topo. Sem frame no Figma: E23 e E50.
 */

// --- Estado compartilhado ----------------------------------------------------------

type Conta = {
  pessoa: PessoaDaConta;
  sair: () => Promise<void>;
  folhaAberta: boolean;
  mudarFolha: (aberta: boolean) => void;
  abrirEditar: () => void;
  abrirSenha: () => void;
  abrirAparelho: () => void;
};

const ContextoDaConta = createContext<Conta | null>(null);

export function useConta() {
  const conta = useContext(ContextoDaConta);
  if (!conta) throw new Error("useConta() fora do <ProvedorDaConta>");
  return conta;
}

/**
 * Guarda a folha “Sua conta” e as janelas da conta: o menu do computador e o avatar do celular abrem as
 * mesmas. As janelas ficam fora do menu, que fecha ao escolher o item.
 */
export function ProvedorDaConta({
  pessoa,
  regrasDaSenha,
  sair,
  children,
}: {
  pessoa: PessoaDaConta;
  regrasDaSenha: RegrasDaSenha;
  sair: () => Promise<void>;
  children: React.ReactNode;
}) {
  const caminho = usePathname();
  const [folhaEm, setFolhaEm] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  // `vez` muda a cada abertura: a janela abre em branco, e o conteúdo não troca enquanto ela fecha.
  const [senha, setSenha] = useState({ aberta: false, vez: 0 });
  const [aparelho, setAparelho] = useState({ aberta: false, vez: 0 });
  const mudarFolha = useCallback((aberta: boolean) => setFolhaEm(aberta ? caminho : null), [caminho]);
  const abrirEditar = useCallback(() => {
    setFolhaEm(null);
    setEditando(true);
  }, []);
  const abrirSenha = useCallback(() => {
    setFolhaEm(null);
    setSenha(({ vez }) => ({ aberta: true, vez: vez + 1 }));
  }, []);
  const abrirAparelho = useCallback(() => {
    setFolhaEm(null);
    setAparelho(({ vez }) => ({ aberta: true, vez: vez + 1 }));
  }, []);

  return (
    <ContextoDaConta value={{ pessoa, sair, folhaAberta: folhaEm === caminho, mudarFolha, abrirEditar, abrirSenha, abrirAparelho }}>
      {children}
      <FolhaSuaConta />
      <EditarPerfil pessoa={pessoa} aberto={editando} aoMudar={setEditando} />
      <JanelasDeSeguranca
        nome={pessoa.nome}
        regrasDaSenha={regrasDaSenha}
        senha={senha}
        aoMudarSenha={(aberta) => setSenha((s) => ({ ...s, aberta }))}
        aparelho={aparelho}
        aoFecharAparelho={() => setAparelho((a) => ({ ...a, aberta: false }))}
      />
    </ContextoDaConta>
  );
}

type Janela = { aberta: boolean; vez: number };

/**
 * Lê a largura da tela fora do ProvedorDaConta: ali, a mudança de largura mudaria o contexto do painel
 * todo, e a página que ainda está chegando do servidor aparecia em dobro.
 */
function JanelasDeSeguranca({
  nome,
  regrasDaSenha,
  senha,
  aoMudarSenha,
  aparelho,
  aoFecharAparelho,
}: {
  nome: string;
  regrasDaSenha: RegrasDaSenha;
  senha: Janela;
  aoMudarSenha: (aberta: boolean) => void;
  aparelho: Janela;
  aoFecharAparelho: () => void;
}) {
  const grande = useTelaGrande();
  return (
    <>
      <AlterarSenha key={senha.vez} grande={grande} nome={nome} regras={regrasDaSenha} aberto={senha.aberta} aoMudar={aoMudarSenha} />
      <TrocarAparelho key={`aparelho-${aparelho.vez}`} grande={grande} aberto={aparelho.aberta} aoFechar={aoFecharAparelho} />
    </>
  );
}

function sairDoPainel(pessoa: PessoaDaConta, sair: () => Promise<void>) {
  // Computador compartilhado (E40): apaga os rascunhos já salvos desta pessoa antes de sair.
  limparAoSair(armazemDoNavegador(), pessoa.id);
  void sair();
}

// --- Computador: cartão do menu lateral -------------------------------------------------

const ITEM_DO_MENU =
  "flex min-h-11 cursor-default items-center gap-3 rounded-[12px] px-3 texto-pequeno text-texto-primario outline-none select-none data-[highlighted]:bg-fundo-superficie-alt";

/** O cartão do pé do menu lateral vira o botão do menu da conta (E78). */
export function MenuDaConta() {
  const { pessoa, sair, abrirEditar, abrirSenha, abrirAparelho } = useConta();
  // A janela abre depois que o menu fecha e devolve o foco ao cartão: assim o foco vai para o primeiro
  // campo e, ao fechar a janela, volta para o cartão.
  const depoisDeFechar = useRef<(() => void) | null>(null);

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={`Sua conta: ${pessoa.nome}`}
          className="flex w-full items-center gap-3 rounded-[14px] bg-sobre-escuro-superficie p-3 text-left outline-none hover:bg-sobre-escuro-chip focus-visible:ring-2 focus-visible:ring-destaque-amarelo data-[state=open]:bg-sobre-escuro-chip"
        >
          <CartaoDaPessoa pessoa={pessoa} sobreEscuro />
          <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-texto-invertido-sec" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          onCloseAutoFocus={() => {
            depoisDeFechar.current?.();
            depoisDeFechar.current = null;
          }}
          className="z-50 flex w-[max(var(--radix-dropdown-menu-trigger-width),240px)] flex-col gap-0.5 rounded-[18px] border border-borda-padrao bg-fundo-superficie p-2 shadow-[0_12px_32px_rgb(11_20_36/0.16)]"
        >
          <DropdownMenu.Label className="flex flex-col px-3 pt-1.5 pb-2">
            <span className="wrap-break-word texto-corpo-destaque text-texto-primario">{pessoa.nome}</span>
            <span className="texto-pequeno text-texto-secundario">{NOME_DO_PERFIL[pessoa.perfil]}</span>
          </DropdownMenu.Label>
          <DropdownMenu.Item className={ITEM_DO_MENU} onSelect={() => (depoisDeFechar.current = abrirEditar)}>
            <UserPen aria-hidden className="size-[18px] text-texto-secundario" />
            Editar perfil
          </DropdownMenu.Item>
          <DropdownMenu.Item className={ITEM_DO_MENU} onSelect={() => (depoisDeFechar.current = abrirSenha)}>
            <KeyRound aria-hidden className="size-[18px] text-texto-secundario" />
            Alterar senha
          </DropdownMenu.Item>
          <DropdownMenu.Item className={ITEM_DO_MENU} onSelect={() => (depoisDeFechar.current = abrirAparelho)}>
            <Smartphone aria-hidden className="size-[18px] shrink-0 text-texto-secundario" />
            Trocar o aparelho das duas etapas
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="mx-2 my-1 h-px bg-borda-padrao" />
          {/* O mesmo sol e lua do site (E78): segue o aparelho até a pessoa escolher. */}
          <div className="flex min-h-11 items-center justify-between gap-3 px-3">
            <span className="texto-pequeno text-texto-primario">Tema</span>
            <TemaNoMenu />
          </div>
          <DropdownMenu.Separator className="mx-2 my-1 h-px bg-borda-padrao" />
          <DropdownMenu.Item className={ITEM_DO_MENU} onSelect={() => sairDoPainel(pessoa, sair)}>
            <LogOut aria-hidden className="size-[18px] text-texto-secundario" />
            Sair
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

// --- Celular: avatar do topo e folha “Sua conta” ------------------------------------------

/** O avatar do topo do celular abre a folha “Sua conta” (E78; antes abria o “Mais”). */
export function BotaoDaContaNoTopo() {
  const { pessoa, folhaAberta, mudarFolha } = useConta();
  const botao = useRef<HTMLButtonElement>(null);
  const fechar = useCallback(() => mudarFolha(false), [mudarFolha]);
  useFecharQuandoSumir(botao, fechar);
  return (
    <button
      ref={botao}
      type="button"
      aria-label="Sua conta"
      aria-haspopup="dialog"
      aria-expanded={folhaAberta}
      onClick={() => mudarFolha(true)}
      className="alvo-toque flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-texto-invertido"
    >
      <AvatarDaPessoa pessoa={pessoa} tamanho="topo" />
    </button>
  );
}

const LINHA_DA_FOLHA =
  "flex min-h-12 w-full items-center gap-3 rounded-[12px] px-3 text-left texto-navegacao text-texto-primario outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-fundo-superficie-alt";

function FolhaSuaConta() {
  const { pessoa, sair, folhaAberta, mudarFolha, abrirEditar, abrirSenha, abrirAparelho } = useConta();
  // Ao girar o tablet, a folha fecha pelo botão do topo, que some da tela (useFecharQuandoSumir).

  return (
    <Drawer open={folhaAberta} onOpenChange={mudarFolha}>
      <DrawerContent aria-describedby={undefined}>
        <DrawerHeader titulo="Sua conta" oculto />
        <DrawerBody className="gap-3 pt-2">
          <div className="flex items-center gap-3 rounded-[14px] bg-fundo-superficie-alt p-3">
            <CartaoDaPessoa pessoa={pessoa} />
          </div>
          <button type="button" className={LINHA_DA_FOLHA} onClick={abrirEditar}>
            <UserPen aria-hidden className="size-5 text-texto-secundario" />
            Editar perfil
          </button>
          <button type="button" className={LINHA_DA_FOLHA} onClick={abrirSenha}>
            <KeyRound aria-hidden className="size-5 text-texto-secundario" />
            Alterar senha
          </button>
          <button type="button" className={LINHA_DA_FOLHA} onClick={abrirAparelho}>
            <Smartphone aria-hidden className="size-5 shrink-0 text-texto-secundario" />
            Trocar o aparelho das duas etapas
          </button>
          <div className="flex min-h-12 items-center justify-between gap-3 border-t border-borda-padrao px-3 pt-3">
            <span className="texto-navegacao text-texto-primario">Tema</span>
            <AlternarTemaSite />
          </div>
          <div className="border-t border-borda-padrao pt-3">
            <button type="button" className={LINHA_DA_FOLHA} onClick={() => sairDoPainel(pessoa, sair)}>
              <LogOut aria-hidden className="size-5 text-texto-secundario" />
              Sair
            </button>
          </div>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}
