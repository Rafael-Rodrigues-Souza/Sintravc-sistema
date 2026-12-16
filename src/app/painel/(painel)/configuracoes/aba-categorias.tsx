"use client";

import { ArrowDown, ArrowUp, MoreHorizontal, Pencil, Plus, Tags, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import * as React from "react";
import { toast } from "sonner";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { SeloCategoria } from "@/components/selo-categoria";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogFooter } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { CategoriaDaLista } from "@/lib/categorias";
import { NOME_DO_ESCOPO } from "@/lib/categorias/regras";
import { cn } from "@/lib/utils";

import { acaoExcluirCategoria, acaoMoverCategoria } from "./acoes";
import { ModalCategoria } from "./modal-categoria";

const ondeAparece = (c: CategoriaDaLista) => c.escopos.map((e) => NOME_DO_ESCOPO[e]).join(", ");
const itens = (n: number) => (n === 1 ? "1 item" : `${n} itens`);

/** Configurações › Categorias (RF54, E15, P1, E72; Figma 117:3030). Abaixo de lg, a tabela vira cartões (E50). */
export function AbaCategorias({ categorias }: { categorias: CategoriaDaLista[] }) {
  const router = useRouter();
  const [modal, setModal] = React.useState<{ aberto: boolean; categoria: CategoriaDaLista | null; voltarPara?: HTMLElement | null }>({
    aberto: false,
    categoria: null,
  });
  const [excluir, setExcluir] = React.useState<CategoriaDaLista | null>(null);
  const voltarDaExclusao = React.useRef<HTMLElement | null>(null);
  const [recusa, setRecusa] = React.useState<string | null>(null);
  const [ocupado, setOcupado] = React.useState(false);

  const nova = () => setModal({ aberto: true, categoria: null });

  const mover = async (c: CategoriaDaLista, direcao: "subir" | "descer") => {
    const r = await acaoMoverCategoria({ id: c.id, direcao }).catch(() => SEM_CONEXAO);
    if (r.tipo === "erro") {
      toast.error(r.mensagem, { duration: Infinity, closeButton: true });
      return;
    }
    toast.success(direcao === "subir" ? `${c.nome} subiu na ordem` : `${c.nome} desceu na ordem`);
    router.refresh();
  };

  const confirmarExclusao = async () => {
    if (!excluir) return;
    setOcupado(true);
    const r = await acaoExcluirCategoria({ id: excluir.id }).catch(() => SEM_CONEXAO);
    setOcupado(false);
    if (r.tipo === "erro") {
      // Em uso: a própria confirmação passa a dizer onde (E72).
      if ("emUso" in r && r.emUso) setRecusa(r.mensagem);
      else toast.error(r.mensagem, { duration: Infinity, closeButton: true });
      return;
    }
    toast.success(`Categoria ${excluir.nome} excluída`);
    setExcluir(null);
    router.refresh();
  };

  const menu = (c: CategoriaDaLista, i: number) => (
    <Menu
      categoria={c}
      primeira={i === 0}
      ultima={i === categorias.length - 1}
      aoEditar={(gatilho) => setModal({ aberto: true, categoria: c, voltarPara: gatilho })}
      aoMover={(d) => void mover(c, d)}
      aoExcluir={(gatilho) => {
        voltarDaExclusao.current = gatilho;
        setRecusa(null);
        setExcluir(c);
      }}
    />
  );

  return (
    <section
      aria-labelledby="categorias-titulo"
      className="flex min-w-0 flex-col gap-4 lg:max-w-[960px] lg:overflow-hidden lg:rounded-[20px] lg:border lg:border-borda-padrao lg:bg-fundo-superficie"
    >
      <div className="flex items-start justify-between gap-4 lg:px-6 lg:pt-5">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="categorias-titulo" className="texto-titulo-card text-texto-primario">
            Categorias
          </h2>
          <p className="texto-pequeno text-texto-secundario">Filtram o site e as listas do painel, na ordem desta lista.</p>
        </div>
        <Button onClick={nova} aria-label="Nova categoria" className="shrink-0 rounded-full">
          <Plus aria-hidden />
          <span aria-hidden>
            Nova<span className="hidden sm:inline"> categoria</span>
          </span>
        </Button>
      </div>

      {categorias.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-[20px] border border-dashed border-borda-padrao px-6 py-12 text-center lg:mx-6 lg:mb-6">
          <span className="flex size-14 items-center justify-center rounded-full bg-status-neutro-fundo text-texto-secundario">
            <Tags aria-hidden className="size-6" />
          </span>
          <p className="texto-corpo text-texto-secundario">Nenhuma categoria ainda. Crie a primeira para usar em Notícias, Documentos, Rádio Chofer ou Benefícios.</p>
          <Button variant="secundario" size="pequeno" onClick={nova}>
            <Plus aria-hidden />
            Nova categoria
          </Button>
        </div>
      ) : (
        <>
          <table className="hidden w-full lg:table">
            <caption className="sr-only">Categorias, na ordem do site</caption>
            <thead className="bg-fundo-superficie-alt">
              <tr className="texto-etiqueta text-texto-terciario uppercase">
                <th scope="col" className="px-6 py-3 text-left font-semibold">
                  Nome
                </th>
                <th scope="col" className="px-3 py-3 text-left font-semibold">
                  Aparece em
                </th>
                <th scope="col" className="w-[120px] px-3 py-3 text-left font-semibold">
                  Em uso
                </th>
                <th scope="col" className="w-[72px] px-6 py-3">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {categorias.map((c, i) => (
                <tr key={c.id} data-testid="linha-categoria" className="border-t border-borda-padrao">
                  <td className="px-6 py-3.5">
                    <SeloCategoria nome={c.nome} cor={c.cor} />
                  </td>
                  <td className="px-3 py-3.5 texto-pequeno text-texto-primario">{ondeAparece(c)}</td>
                  <td className="px-3 py-3.5 texto-pequeno text-texto-primario tabular-nums">{c.usos === 0 ? "—" : itens(c.usos)}</td>
                  <td className="px-6 py-3.5 text-right">{menu(c, i)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="flex flex-col gap-3 lg:hidden">
            {categorias.map((c, i) => (
              <li key={c.id} data-testid="cartao-categoria" className="flex items-start gap-3 rounded-[20px] border border-borda-padrao bg-fundo-superficie p-4">
                <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
                  <SeloCategoria nome={c.nome} cor={c.cor} className="max-w-full break-words" />
                  <p className="texto-pequeno text-texto-secundario">
                    {ondeAparece(c)} · {c.usos === 0 ? "sem uso" : `em uso em ${itens(c.usos)}`}
                  </p>
                </div>
                {menu(c, i)}
              </li>
            ))}
          </ul>
        </>
      )}

      <ModalCategoria
        aberto={modal.aberto}
        categoria={modal.categoria}
        voltarPara={modal.voltarPara}
        aoMudar={(aberto) => setModal((m) => ({ ...m, aberto }))}
        aoSalvar={() => {
          setModal((m) => ({ ...m, aberto: false }));
          router.refresh();
        }}
      />

      <AlertDialog open={!!excluir} onOpenChange={(aberta) => !aberta && !ocupado && setExcluir(null)}>
        {excluir ? (
          <AlertDialogContent
            icone="/painel/icone-lixeira.svg"
            tom="perigo"
            onCloseAutoFocus={(e) => {
              // Aberta pelo menu ⋯: o foco volta ao botão do menu, se a categoria ainda estiver na lista.
              if (!voltarDaExclusao.current?.isConnected) return;
              e.preventDefault();
              voltarDaExclusao.current.focus();
            }}
            titulo={recusa ? "Não dá para excluir" : `Excluir a categoria ${excluir.nome}?`}
            descricao={
              recusa ? (
                <>
                  <span className="block texto-corpo text-texto-primario">{recusa.replace("Não dá para excluir: a", "A")}</span>
                  <span className="mt-2 block">Troque a categoria desses itens e tente de novo.</span>
                </>
              ) : (
                "Ela some dos filtros do site e das listas do painel. Esta ação não pode ser desfeita."
              )
            }
          >
            <AlertDialogFooter>
              <AlertDialogCancel asChild>
                <Button variant="secundario" size="pequeno" disabled={ocupado}>
                  {recusa ? "Fechar" : "Cancelar"}
                </Button>
              </AlertDialogCancel>
              {recusa ? null : (
                <Button carregando={ocupado} variant="perigo" size="pequeno" disabled={ocupado} onClick={confirmarExclusao}>
                  {ocupado ? "Aguarde…" : "Excluir categoria"}
                </Button>
              )}
            </AlertDialogFooter>
          </AlertDialogContent>
        ) : null}
      </AlertDialog>
    </section>
  );
}

function Menu({
  categoria,
  primeira,
  ultima,
  aoEditar,
  aoMover,
  aoExcluir,
}: {
  categoria: CategoriaDaLista;
  primeira: boolean;
  ultima: boolean;
  aoEditar: (gatilho: HTMLButtonElement | null) => void;
  aoMover: (direcao: "subir" | "descer") => void;
  aoExcluir: (gatilho: HTMLButtonElement | null) => void;
}) {
  const classeDoItem =
    "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2.5 texto-pequeno text-texto-primario outline-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 data-[highlighted]:bg-fundo-superficie-alt";
  const gatilho = React.useRef<HTMLButtonElement>(null);
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button
          ref={gatilho}
          type="button"
          aria-label={`Ações de ${categoria.nome}`}
          className="alvo-toque inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] border border-borda-padrao text-texto-secundario outline-none hover:bg-fundo-superficie-alt focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 flex min-w-[220px] flex-col gap-0.5 rounded-[14px] border border-borda-padrao bg-fundo-superficie p-1.5 shadow-[0_12px_32px_rgb(11_20_36/0.16)]"
        >
          <DropdownMenu.Item onSelect={() => aoEditar(gatilho.current)} className={classeDoItem}>
            <Pencil aria-hidden className="size-4" />
            Editar
          </DropdownMenu.Item>
          <DropdownMenu.Item disabled={primeira} onSelect={() => aoMover("subir")} className={classeDoItem}>
            <ArrowUp aria-hidden className="size-4" />
            Subir
          </DropdownMenu.Item>
          <DropdownMenu.Item disabled={ultima} onSelect={() => aoMover("descer")} className={classeDoItem}>
            <ArrowDown aria-hidden className="size-4" />
            Descer
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="mx-2 my-1 h-px bg-borda-padrao" />
          <DropdownMenu.Item onSelect={() => aoExcluir(gatilho.current)} className={cn(classeDoItem, "text-destaque-vermelho")}>
            <Trash2 aria-hidden className="size-4" />
            Excluir
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
