"use client";

import { Check, ChevronsUpDown, LogOut, UserPen } from "lucide-react";
import { useTheme } from "next-themes";
import { usePathname } from "next/navigation";
import { DropdownMenu, RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { createContext, useCallback, useContext, useRef, useState, useSyncExternalStore } from "react";

import { AvatarDaPessoa, type PessoaDaConta } from "@/components/painel/avatar-da-pessoa";
import { EditarPerfil } from "@/components/painel/editar-perfil";
import { useFecharQuandoSumir } from "@/components/painel/use-fechar-quando-sumir";
import { Drawer, DrawerBody, DrawerContent, DrawerHeader } from "@/components/ui/drawer";
import { armazemDoNavegador, limparAoSair } from "@/lib/conteudos/fila-rascunho";
import { NOME_DO_PERFIL } from "@/lib/permissoes";
import { cn } from "@/lib/utils";

/**
 * Menu da conta (US44, E78): o avatar abre Editar perfil, Tema e Sair. No computador, um menu pequeno
 * que sobe do cartão do pé do menu lateral; no celular e no tablet em pé, a folha “Sua conta”, aberta
 * pelo avatar do topo. Sem frame no Figma: E23 e E50.
 */

// --- Tema ---------------------------------------------------------------------------

export const OPCOES_DO_TEMA = [
  { valor: "light", rotulo: "Claro" },
  { valor: "dark", rotulo: "Escuro" },
  { valor: "system", rotulo: "Igual ao aparelho" },
] as const;

const semInscricao = () => () => {};

/** O tema escolhido neste navegador (E78). Só depois de montar: no servidor, o next-themes não sabe qual é. */
function useTemaEscolhido() {
  const { theme, setTheme } = useTheme();
  const montado = useSyncExternalStore(semInscricao, () => true, () => false);
  return { tema: montado ? (theme ?? "system") : undefined, setTheme };
}

// --- Estado compartilhado ----------------------------------------------------------

type Conta = {
  pessoa: PessoaDaConta;
  sair: () => Promise<void>;
  folhaAberta: boolean;
  mudarFolha: (aberta: boolean) => void;
  abrirEditar: () => void;
};

const ContextoDaConta = createContext<Conta | null>(null);

export function useConta() {
  const conta = useContext(ContextoDaConta);
  if (!conta) throw new Error("useConta() fora do <ProvedorDaConta>");
  return conta;
}

/**
 * Guarda a folha “Sua conta” e o Editar perfil: o menu do computador e o avatar do celular abrem os
 * mesmos. O Editar perfil fica fora do menu, que fecha ao escolher o item.
 */
export function ProvedorDaConta({
  pessoa,
  sair,
  children,
}: {
  pessoa: PessoaDaConta;
  sair: () => Promise<void>;
  children: React.ReactNode;
}) {
  const caminho = usePathname();
  const [folhaEm, setFolhaEm] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const mudarFolha = useCallback((aberta: boolean) => setFolhaEm(aberta ? caminho : null), [caminho]);
  const abrirEditar = useCallback(() => {
    setFolhaEm(null);
    setEditando(true);
  }, []);

  return (
    <ContextoDaConta value={{ pessoa, sair, folhaAberta: folhaEm === caminho, mudarFolha, abrirEditar }}>
      {children}
      <FolhaSuaConta />
      <EditarPerfil pessoa={pessoa} aberto={editando} aoMudar={setEditando} />
    </ContextoDaConta>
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
  const { pessoa, sair, abrirEditar } = useConta();
  const { tema, setTheme } = useTemaEscolhido();

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={`Sua conta: ${pessoa.nome}`}
          className="flex w-full items-center gap-3 rounded-[14px] bg-sobre-escuro-superficie p-3 text-left outline-none hover:bg-sobre-escuro-chip focus-visible:ring-2 focus-visible:ring-destaque-amarelo data-[state=open]:bg-sobre-escuro-chip"
        >
          <AvatarDaPessoa pessoa={pessoa} />
          {/* Nome e perfil quebram a linha em vez de cortar: o menu tem largura fixa (E48). */}
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="wrap-break-word texto-titulo-card-pequeno text-texto-invertido">{pessoa.nome}</span>
            <span className="wrap-break-word texto-pequeno text-texto-invertido-sec">{NOME_DO_PERFIL[pessoa.perfil]}</span>
          </span>
          <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-texto-invertido-sec" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          className="z-50 flex w-[max(var(--radix-dropdown-menu-trigger-width),240px)] flex-col gap-0.5 rounded-[18px] border border-borda-padrao bg-fundo-superficie p-2 shadow-[0_12px_32px_rgb(11_20_36/0.16)]"
        >
          <DropdownMenu.Label className="flex flex-col px-3 pt-1.5 pb-2">
            <span className="wrap-break-word texto-corpo-destaque text-texto-primario">{pessoa.nome}</span>
            <span className="texto-pequeno text-texto-secundario">{NOME_DO_PERFIL[pessoa.perfil]}</span>
          </DropdownMenu.Label>
          <DropdownMenu.Item className={ITEM_DO_MENU} onSelect={abrirEditar}>
            <UserPen aria-hidden className="size-[18px] text-texto-secundario" />
            Editar perfil
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="mx-2 my-1 h-px bg-borda-padrao" />
          <DropdownMenu.Label className="px-3 pt-1 pb-0.5 texto-etiqueta text-texto-terciario">Tema</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={tema} onValueChange={setTheme}>
            {OPCOES_DO_TEMA.map((opcao) => (
              <DropdownMenu.RadioItem key={opcao.valor} value={opcao.valor} className={ITEM_DO_MENU}>
                <span className="flex size-[18px] items-center justify-center">
                  <DropdownMenu.ItemIndicator>
                    <Check aria-hidden className="size-[18px] text-destaque-azul" />
                  </DropdownMenu.ItemIndicator>
                </span>
                {opcao.rotulo}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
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
  const { pessoa, sair, folhaAberta, mudarFolha, abrirEditar } = useConta();
  const { tema, setTheme } = useTemaEscolhido();
  // Ao girar o tablet, a folha fecha pelo botão do topo, que some da tela (useFecharQuandoSumir).

  return (
    <Drawer open={folhaAberta} onOpenChange={mudarFolha}>
      <DrawerContent aria-describedby={undefined}>
        <DrawerHeader titulo="Sua conta" oculto />
        <DrawerBody className="gap-3 pt-2">
          <div className="flex items-center gap-3 rounded-[14px] bg-fundo-superficie-alt p-3">
            <AvatarDaPessoa pessoa={pessoa} />
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="wrap-break-word texto-titulo-card-pequeno text-texto-primario">{pessoa.nome}</p>
              <p className="wrap-break-word texto-pequeno text-texto-secundario">{NOME_DO_PERFIL[pessoa.perfil]}</p>
            </div>
          </div>
          <button type="button" className={LINHA_DA_FOLHA} onClick={abrirEditar}>
            <UserPen aria-hidden className="size-5 text-texto-secundario" />
            Editar perfil
          </button>
          <div className="flex flex-col gap-1 border-t border-borda-padrao pt-3">
            <p id="folha-conta-tema" className="pb-1 pl-3 texto-etiqueta text-texto-terciario">
              Tema
            </p>
            <RadioGroupPrimitive.Root value={tema} onValueChange={setTheme} aria-labelledby="folha-conta-tema" className="flex flex-col gap-1">
              {OPCOES_DO_TEMA.map((opcao) => (
                <RadioGroupPrimitive.Item key={opcao.valor} value={opcao.valor} className={cn(LINHA_DA_FOLHA, "group")}>
                  <span className="flex size-5 items-center justify-center">
                    <Check aria-hidden className="size-5 text-destaque-azul opacity-0 group-data-[state=checked]:opacity-100" />
                  </span>
                  {opcao.rotulo}
                </RadioGroupPrimitive.Item>
              ))}
            </RadioGroupPrimitive.Root>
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
