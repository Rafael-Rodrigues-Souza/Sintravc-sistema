"use client";

import { Bell, BellOff, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { toast } from "sonner";

import {
  acaoBuscar,
  acaoContarNaoLidas,
  acaoListarNotificacoes,
  acaoMarcarLida,
  acaoMarcarTodasLidas,
} from "@/app/painel/(painel)/acoes-do-topo";
import { IconeFigma } from "@/components/icone-figma";
import { MarcadorQueDesliza } from "@/components/painel/marcador-que-desliza";
import { ICONES } from "@/components/painel/navegacao-lateral";
import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { CommandDialog, Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { JANELA_ESMAECE, JANELA_LATERAL } from "@/components/ui/janela";
import { Skeleton } from "@/components/ui/skeleton";
import type { GrupoDaBusca } from "@/lib/busca";
import type { Notificacao } from "@/lib/notificacoes";
import { linkSeguro, tituloDaNotificacao } from "@/lib/notificacoes/textos";
import { contagem } from "@/lib/textos";
import { telaComBarraPropria, type ItemDoMenu } from "@/lib/permissoes/menu";
import { diaRelativo, quandoRelativo } from "@/lib/visao-geral/textos";
import { cn } from "@/lib/utils";

/**
 * O topo do painel (E74): a busca global (Ctrl K ou ⌘K) e o sino com o painel lateral de notificações.
 * O estado fica aqui, no layout: o topo do computador e o do celular abrem os mesmos.
 */

type Topo = { abrirBusca: () => void; abrirNotificacoes: () => void; naoLidas: number };
const ContextoDoTopo = createContext<Topo | null>(null);

function useTopo() {
  const topo = useContext(ContextoDoTopo);
  if (!topo) throw new Error("useTopo() fora do <ProvedorDoTopo>");
  return topo;
}

/** O foco volta para onde estava ao abrir (o botão do topo, ou o campo em que a pessoa estava no Ctrl K). */
function useFocoDeVolta() {
  // Estável entre renderizações (o atalho do teclado depende dele).
  const [foco] = useState(() => {
    let antes: HTMLElement | null = null;
    return {
      guardar: () => {
        antes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      },
      devolver: (evento: Event) => {
        evento.preventDefault();
        antes?.focus();
      },
    };
  });
  return foco;
}

export function ProvedorDoTopo({ areas, podeVerAtividade, children }: { areas: ItemDoMenu[]; podeVerAtividade: boolean; children: React.ReactNode }) {
  const caminho = usePathname();
  const [busca, setBusca] = useState(false);
  const [notificacoes, setNotificacoes] = useState(false);
  const [naoLidas, setNaoLidas] = useState(0);
  const foco = useFocoDeVolta();

  // shortcut: o número só muda ao abrir uma tela e depois de marcar; sem atualização periódica (E74).
  const contar = useCallback(() => {
    acaoContarNaoLidas().then(setNaoLidas, () => {});
  }, []);
  useEffect(contar, [caminho, contar]);

  useEffect(() => {
    const aoTeclar = (evento: KeyboardEvent) => {
      if ((evento.ctrlKey || evento.metaKey) && !evento.altKey && evento.key.toLowerCase() === "k") {
        evento.preventDefault(); // no Chrome, o Ctrl K iria para a barra de endereço
        setBusca((aberta) => {
          if (!aberta) foco.guardar();
          return !aberta;
        });
      }
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [foco]);

  const topo: Topo = {
    abrirBusca: () => {
      foco.guardar();
      setBusca(true);
    },
    abrirNotificacoes: () => {
      foco.guardar();
      contar(); // a aba “Não lidas” usa o mesmo número do sino
      setNotificacoes(true);
    },
    naoLidas,
  };

  return (
    <ContextoDoTopo value={topo}>
      {children}
      <BuscaGlobal aberta={busca} aoMudar={setBusca} areas={areas} devolverFoco={foco.devolver} />
      <PainelNotificacoes
        aberto={notificacoes}
        aoMudar={setNotificacoes}
        podeVerAtividade={podeVerAtividade}
        devolverFoco={foco.devolver}
        totalNaoLidas={naoLidas}
        aoMarcar={contar}
      />
    </ContextoDoTopo>
  );
}

// --- Gatilhos ---------------------------------------------------------------------------------

/** O topo do computador (a partir de lg, Figma 109:673): busca e sino. O editor tem barra própria. */
export function BarraDoTopo() {
  const caminho = usePathname();
  if (telaComBarraPropria(caminho)) return null;
  return (
    <div className="sticky top-0 z-30 hidden h-16 shrink-0 items-center justify-between gap-4 border-b border-borda-padrao bg-fundo-superficie px-10 lg:flex">
      <BotaoBusca />
      <BotaoSino />
    </div>
  );
}

export function BotaoBusca({ redondo = false }: { redondo?: boolean }) {
  const { abrirBusca } = useTopo();
  if (redondo) {
    return (
      <button type="button" aria-label="Buscar" aria-haspopup="dialog" onClick={abrirBusca} className={REDONDO_ESCURO}>
        <Search aria-hidden className="size-5" />
      </button>
    );
  }
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
      onClick={abrirBusca}
      className="flex h-11 w-full max-w-[440px] items-center gap-3 rounded-full border border-borda-padrao bg-fundo-superficie-alt px-4 text-left texto-pequeno text-texto-secundario outline-none hover:border-borda-forte focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      <Search aria-hidden className="size-[18px] shrink-0" />
      <span className="min-w-0 flex-1 truncate">Buscar conteúdos, arquivos e categorias…</span>
      <kbd aria-hidden className="rounded-[6px] border border-borda-padrao bg-fundo-superficie px-1.5 py-0.5 texto-etiqueta uppercase">
        Ctrl K
      </kbd>
    </button>
  );
}

const REDONDO_ESCURO =
  "alvo-toque relative flex size-10 items-center justify-center rounded-full bg-sobre-escuro-superficie text-texto-invertido outline-none focus-visible:ring-2 focus-visible:ring-texto-invertido";

export function BotaoSino({ redondo = false }: { redondo?: boolean }) {
  const { abrirNotificacoes, naoLidas } = useTopo();
  return (
    <button
      type="button"
      aria-label={naoLidas ? `Notificações, ${contagem(naoLidas, "não lida", "não lidas")}` : "Notificações"}
      aria-haspopup="dialog"
      onClick={abrirNotificacoes}
      className={
        redondo
          ? REDONDO_ESCURO
          : "alvo-toque relative flex size-11 items-center justify-center rounded-full border border-borda-padrao text-texto-primario outline-none hover:bg-fundo-superficie-alt focus-visible:ring-[3px] focus-visible:ring-ring"
      }
    >
      <Bell aria-hidden className="size-5" />
      {naoLidas ? (
        <span
          aria-hidden
          className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destaque-vermelho px-1 texto-etiqueta text-texto-invertido dark:text-destaque-marinho-fixo"
        >
          {naoLidas > 99 ? "99+" : naoLidas}
        </span>
      ) : null}
    </button>
  );
}

// --- Busca global -----------------------------------------------------------------------------

const ESPERA_MS = 250;
const normalizar = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function BuscaGlobal({
  aberta,
  aoMudar,
  areas,
  devolverFoco,
}: {
  aberta: boolean;
  aoMudar: (aberta: boolean) => void;
  areas: ItemDoMenu[];
  devolverFoco: (evento: Event) => void;
}) {
  const router = useRouter();
  const [termo, setTermo] = useState("");
  const [grupos, setGrupos] = useState<GrupoDaBusca[]>([]);
  const [buscando, setBuscando] = useState(false);
  const pedido = useRef(0);
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);

  const mudarTermo = (novo: string) => {
    setTermo(novo);
    const atual = ++pedido.current; // só a resposta do último pedido vale
    clearTimeout(espera.current);
    if (novo.trim().length < 2) {
      setGrupos([]);
      setBuscando(false);
      return;
    }
    setBuscando(true);
    espera.current = setTimeout(() => {
      acaoBuscar(novo).then(
        (r) => atual === pedido.current && (setGrupos(r), setBuscando(false)),
        () => atual === pedido.current && (setGrupos([]), setBuscando(false)),
      );
    }, ESPERA_MS);
  };

  const mudar = (abrir: boolean) => {
    if (!abrir) mudarTermo("");
    aoMudar(abrir);
  };
  const ir = (href: string) => {
    mudar(false);
    router.push(href);
  };

  const areasQueBatem = areas.filter((a) => normalizar(a.rotulo).includes(normalizar(termo.trim())));
  const curto = termo.trim().length < 2;

  return (
    <CommandDialog
      open={aberta}
      onOpenChange={mudar}
      titulo="Buscar no painel"
      descricao="Digite para buscar conteúdos, arquivos e categorias. Use as setas para escolher e Enter para abrir."
      // O Radix devolve o foco ao gatilho; aqui não há gatilho fixo (o Ctrl K vale de qualquer lugar).
      onCloseAutoFocus={devolverFoco}
    >
        <Command shouldFilter={false} loop label="Buscar no painel">
          <CommandInput value={termo} onValueChange={mudarTermo} placeholder="Buscar conteúdos, arquivos e categorias…" />
          <CommandList>
            {areasQueBatem.length > 0 ? (
              <CommandGroup heading="Ir para">
                {areasQueBatem.map((a) => (
                  <CommandItem key={a.area} value={`area:${a.area}`} onSelect={() => ir(a.href)}>
                    <IconeFigma src={ICONES[a.icone] ?? ICONES.LayoutGrid!} tamanho={18} />
                    <span className="texto-rotulo">{a.rotulo}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {grupos.map((g) => (
              <CommandGroup key={g.grupo} heading={g.grupo}>
                {g.itens.map((i) => (
                  <CommandItem key={i.id} value={`${g.grupo}:${i.id}`} onSelect={() => ir(i.href)}>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate texto-rotulo">{i.rotulo}</span>
                      <span className="texto-pequeno text-texto-secundario">{i.detalhe}</span>
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 opacity-60" />
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
            {buscando ? (
              <p role="status" className="px-4 py-3 texto-pequeno text-texto-secundario">
                Buscando…
              </p>
            ) : curto ? (
              <p className="px-4 py-3 texto-pequeno text-texto-secundario">Digite pelo menos 2 letras para buscar conteúdos, arquivos e categorias.</p>
            ) : (
              <CommandEmpty>Nada encontrado para “{termo.trim()}”. Confira a grafia ou tente outra palavra.</CommandEmpty>
            )}
          </CommandList>
        </Command>
    </CommandDialog>
  );
}

// --- Notificações -----------------------------------------------------------------------------

function PainelNotificacoes({
  aberto,
  aoMudar,
  podeVerAtividade,
  devolverFoco,
  totalNaoLidas,
  aoMarcar,
}: {
  aberto: boolean;
  aoMudar: (aberto: boolean) => void;
  podeVerAtividade: boolean;
  devolverFoco: (evento: Event) => void;
  /** contarNaoLidas, sem o limite da lista: o mesmo número do sino. */
  totalNaoLidas: number;
  aoMarcar: () => void;
}) {
  const router = useRouter();
  const [lista, setLista] = useState<Notificacao[] | null>(null);
  const [aba, setAba] = useState<"nao_lidas" | "todas">("nao_lidas");
  // A aba volta para “Não lidas” ao abrir, com o painel fora da tela: fechar por Esc, por clique fora ou
  // por um aviso que leva a outra tela não troca a aba no meio da saída.
  const [abertoAntes, setAbertoAntes] = useState(aberto);
  if (aberto !== abertoAntes) {
    setAbertoAntes(aberto);
    if (aberto) setAba("nao_lidas");
  }

  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    acaoListarNotificacoes().then(
      (l) => vivo && setLista(l),
      () => vivo && setLista([]),
    );
    return () => {
      vivo = false;
    };
  }, [aberto]);

  const naoLidas = lista?.filter((n) => !n.lida) ?? [];
  const mostradas = aba === "nao_lidas" ? naoLidas : (lista ?? []);
  const agora = new Date();
  const porDia = new Map<string, Notificacao[]>();
  for (const n of mostradas) {
    const dia = diaRelativo(n.criadaEm, agora);
    porDia.set(dia, [...(porDia.get(dia) ?? []), n]);
  }

  const abrir = async (n: Notificacao) => {
    if (!n.lida) {
      setLista((l) => l?.map((x) => (x.id === n.id ? { ...x, lida: true } : x)) ?? null);
      await acaoMarcarLida(n.id).catch(() => {});
      aoMarcar();
    }
    const destino = linkSeguro(n.link);
    if (destino) {
      aoMudar(false);
      router.push(destino);
    }
  };
  const marcarTodas = async () => {
    setLista((l) => l?.map((x) => ({ ...x, lida: true })) ?? null);
    const ok = await acaoMarcarTodasLidas().then(
      () => true,
      () => false,
    );
    aoMarcar();
    if (ok) toast.success("Todas as notificações foram marcadas como lidas");
    else toast.error(SEM_CONEXAO.mensagem, { duration: Infinity, closeButton: true });
  };

  return (
    <DialogPrimitive.Root
      open={aberto}
      onOpenChange={aoMudar}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={cn("fixed inset-0 z-50 bg-fundo-sobreposicao", JANELA_ESMAECE)} />
        <DialogPrimitive.Content
          onCloseAutoFocus={devolverFoco}
          className={cn("fixed inset-y-0 right-0 z-50 flex w-full max-w-[440px] flex-col border-l border-borda-padrao bg-fundo-superficie outline-none", JANELA_LATERAL)}
        >
          <div className="flex flex-col gap-3 border-b border-borda-padrao px-5 pt-5 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <DialogPrimitive.Title className="texto-titulo-card-grande text-texto-primario">Notificações</DialogPrimitive.Title>
              <DialogPrimitive.Close
                aria-label="Fechar"
                className="alvo-toque flex size-9 shrink-0 items-center justify-center rounded-full bg-fundo-superficie-alt text-texto-primario outline-none hover:brightness-95 focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <IconeFigma src="/painel/icone-fechar.svg" tamanho={18} />
              </DialogPrimitive.Close>
            </div>
            <DialogPrimitive.Description className="sr-only">Avisos do painel para você. Abrir um aviso marca como lido.</DialogPrimitive.Description>
            <div className="flex items-end justify-between gap-3">
              <div role="group" aria-label="Mostrar" className="relative flex gap-5">
                <MarcadorQueDesliza ativo={aba} className="bottom-0 h-[3px] bg-destaque-amarelo" />
                {(
                  [
                    ["nao_lidas", `Não lidas (${totalNaoLidas})`],
                    ["todas", "Todas"],
                  ] as const
                ).map(([valor, rotulo]) => (
                  <button
                    key={valor}
                    type="button"
                    aria-pressed={aba === valor}
                    onClick={() => setAba(valor)}
                    className={cn(
                      "flex min-h-11 min-w-11 items-end justify-center border-b-[3px] border-transparent pb-2.5 texto-rotulo outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                      aba === valor ? "text-texto-primario" : "text-texto-secundario hover:text-texto-primario",
                    )}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>
              {totalNaoLidas > 0 ? (
                <button
                  type="button"
                  onClick={marcarTodas}
                  className="alvo-toque mb-2.5 texto-pequeno text-destaque-azul underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  Marcar todas como lidas
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-4">
            {lista === null ? (
              <div aria-busy="true" aria-label="Carregando as notificações" className="flex flex-col gap-3 px-2">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-20 rounded-[16px]" />
                ))}
              </div>
            ) : mostradas.length === 0 ? (
              <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-status-neutro-fundo text-texto-secundario">
                  <BellOff className="size-6" />
                </span>
                <p className="texto-corpo text-texto-primario">
                  {aba === "nao_lidas" ? "Nenhuma notificação não lida." : "Nenhuma notificação ainda."}
                </p>
                {aba === "nao_lidas" && (lista?.length ?? 0) > 0 ? (
                  <button type="button" onClick={() => setAba("todas")} className="alvo-toque texto-rotulo text-destaque-azul underline-offset-4 hover:underline">
                    Ver todas
                  </button>
                ) : null}
              </div>
            ) : (
              [...porDia].map(([dia, itens]) => (
                <section key={dia} aria-label={dia} className="flex flex-col gap-1 pb-3">
                  <h3 className="px-2 pb-1 texto-etiqueta text-texto-secundario uppercase">{dia}</h3>
                  <ul className="flex flex-col gap-1">
                    {itens.map((n) => (
                      <li key={n.id}>
                        <button
                          type="button"
                          onClick={() => abrir(n)}
                          className={cn(
                            "relative flex w-full flex-col gap-1 rounded-[16px] px-4 py-3 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                            n.lida ? "hover:bg-fundo-superficie-alt" : "bg-destaque-azul-suave hover:brightness-[0.98]",
                          )}
                        >
                          <span className="flex items-start justify-between gap-3">
                            <span className="texto-titulo-card-pequeno text-texto-primario">{tituloDaNotificacao(n.tipo)}</span>
                            {n.lida ? null : (
                              <>
                                <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-destaque-azul" />
                                <span className="sr-only">(não lida)</span>
                              </>
                            )}
                          </span>
                          <span className="texto-pequeno break-words text-texto-secundario">{n.texto}</span>
                          <span className="texto-pequeno text-texto-terciario">{quandoRelativo(n.criadaEm, agora)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            )}
          </div>

          {podeVerAtividade ? (
            <div className="border-t border-borda-padrao px-6 py-4 text-center">
              <Link
                href="/painel/atividade"
                onClick={() => aoMudar(false)}
                className="alvo-toque inline-flex items-center gap-1 texto-rotulo text-destaque-azul underline-offset-4 hover:underline"
              >
                Ver toda a atividade
                <ChevronRight aria-hidden className="size-4" />
              </Link>
            </div>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
