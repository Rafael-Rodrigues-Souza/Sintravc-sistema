"use client";

import { ListFilter } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Drawer, DrawerBody, DrawerContent, DrawerHeader } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";

type Opcao = { valor: string; rotulo: string };
export type Filtro = { nome: string; rotulo: string; valor: string; opcoes: Opcao[] };

/**
 * Filtro da lista que muda a URL na hora (os filtros ficam no endereço: o link pode ser
 * compartilhado e o Voltar do navegador mantém o filtro). Na linha do desktop, o seletor tem a
 * largura do que está escolhido (field-sizing, onde o navegador tem) e nunca passa do máximo, com o
 * valor cortado (#48): o Safari do iPad não tem field-sizing, e quem segura a linha é o máximo.
 * `larguraTotal` ocupa a linha inteira, sem o máximo (folha de filtros; Mídia no celular, E85).
 */
export function FiltroSelect({
  nome,
  rotulo,
  valor,
  opcoes,
  className,
  larguraTotal = false,
  tambemApagar = [],
}: Filtro & {
  className?: string;
  larguraTotal?: boolean;
  /** Além da página (que sempre volta para a 1), o que mais sai do endereço ao trocar. */
  tambemApagar?: string[];
}) {
  const router = useRouter();
  const caminho = usePathname();
  const parametros = useSearchParams();
  const [pendente, iniciar] = useTransition();

  return (
    <label
      className={cn(
        "flex h-11 items-center gap-1.5 rounded-[12px] border border-borda-padrao bg-fundo-superficie pr-2 pl-3.5 focus-within:ring-[3px] focus-within:ring-ring",
        pendente && "opacity-70",
        larguraTotal && "w-full",
        className,
      )}
    >
      <span className="texto-pequeno text-texto-secundario">{rotulo}:</span>
      <select
        name={nome}
        value={valor}
        onChange={(evento) => {
          const consulta = new URLSearchParams(parametros);
          if (evento.target.value) consulta.set(nome, evento.target.value);
          else consulta.delete(nome);
          for (const parametro of ["pagina", ...tambemApagar]) consulta.delete(parametro);
          // Sem rolar: a tela fica onde a pessoa estava, mesmo com o seletor no meio dela, como nos Relatórios (E86).
          iniciar(() => router.push(`${caminho}${consulta.size ? `?${consulta}` : ""}`, { scroll: false }));
        }}
        className={cn(
          "min-w-0 cursor-pointer truncate bg-transparent texto-titulo-card-pequeno text-texto-primario outline-none field-sizing-content",
          larguraTotal ? "flex-1" : "max-w-36",
        )}
      >
        {opcoes.map((opcao) => (
          <option key={opcao.valor} value={opcao.valor}>
            {opcao.rotulo}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Filtros no celular e no tablet em pé (E49; Figma M 120:3650): o ícone dentro da busca abre uma
 * folha com os mesmos filtros da linha do desktop. A escolha vale na hora (a lista atrás já muda) e o
 * ícone mostra quantos estão ativos.
 */
export function FolhaDeFiltros({ filtros, hrefLimpar }: { filtros: Filtro[]; hrefLimpar: string }) {
  const [aberta, setAberta] = useState(false);
  const ativos = filtros.filter((f) => f.valor).length;
  return (
    <Drawer open={aberta} onOpenChange={setAberta}>
      <button
        type="button"
        onClick={() => setAberta(true)}
        aria-label={ativos ? `Filtros, ${ativos} ${ativos === 1 ? "ativo" : "ativos"}` : "Filtros"}
        className="ao-apertar alvo-toque relative inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] text-texto-secundario outline-none hover:bg-fundo-superficie-alt hover:text-texto-primario focus-visible:ring-[3px] focus-visible:ring-ring lg:hidden"
      >
        <ListFilter aria-hidden className="size-5" />
        {ativos ? (
          <span aria-hidden className="absolute -top-0.5 -right-0.5 flex size-[18px] items-center justify-center rounded-full bg-destaque-amarelo texto-etiqueta text-destaque-marinho-fixo">
            {ativos}
          </span>
        ) : null}
      </button>
      <DrawerContent>
        <DrawerHeader titulo="Filtros" descricao="A lista muda assim que você escolhe." />
        <DrawerBody className="gap-3 px-5">
          {filtros.map((f) => (
            <FiltroSelect key={f.nome} {...f} larguraTotal />
          ))}
          <div className="flex flex-col gap-2.5 pt-2">
            <Button type="button" onClick={() => setAberta(false)}>
              Ver resultados
            </Button>
            {ativos ? (
              <Button asChild variant="secundario">
                <Link href={hrefLimpar} onClick={() => setAberta(false)}>
                  Limpar filtros
                </Link>
              </Button>
            ) : null}
          </div>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}
