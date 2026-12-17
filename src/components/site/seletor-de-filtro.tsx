"use client";

import Form from "next/form";
import { useRef } from "react";

import { AoCarregarFormulario } from "@/components/ao-carregar";
import { IconeFigma } from "@/components/icone-figma";

/**
 * Seletor de filtro do site (E60, E61, E62, E64): “Todas as … (N)” e cada opção com a contagem, no
 * lugar dos chips do Figma. Envia sozinho pelo GET, sem rolar a página; sem JavaScript, o botão
 * “Filtrar” envia. Recriado a cada valor (`key`), para o seletor mostrar o que a URL diz depois do
 * Voltar. Um valor da URL sem item aparece selecionado com (0): o seletor e a lista nunca discordam.
 * Os outros filtros da página que a troca mantém vão em `manter` (campos escondidos; vazio fica fora).
 * Usado nas Últimas notícias da Home, na página Notícias e nos parceiros da página Benefícios.
 */
export function SeletorDeFiltro({
  acao,
  id,
  nome,
  rotulo,
  rotuloDeTodas,
  opcoes,
  atual,
  total,
  rotuloDoFormulario,
  manter = {},
}: {
  /** O endereço da página (o GET volta para ela). */
  acao: string;
  id: string;
  /** O nome do parâmetro na URL (`?categoria=`). */
  nome: string;
  rotulo: string;
  rotuloDeTodas: string;
  opcoes: { valor: string; nome: string; total: number }[];
  atual: string | null;
  total: number;
  rotuloDoFormulario: string;
  /** Outros parâmetros da URL que a troca leva junto (na Notícias, a busca e a ordem). */
  manter?: Record<string, string>;
}) {
  const formulario = useRef<HTMLFormElement>(null);
  const semItem = atual && !opcoes.some((o) => o.valor === atual) ? atual : null;
  return (
    <Form key={atual ?? ""} ref={formulario} action={acao} scroll={false} className="flex items-end gap-3" aria-label={rotuloDoFormulario}>
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:w-[280px] sm:flex-none">
        <label htmlFor={id} className="texto-rotulo text-texto-primario">
          {rotulo}
        </label>
        <div className="relative">
          <IconeFigma src="/site/icone-filtro.svg" tamanho={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-texto-primario" />
          <select
            id={id}
            name={nome}
            defaultValue={atual ?? ""}
            onChange={(e) => {
              // “Todas as …” sai do endereço (sem `?categoria=` vazio). O `key` recria o seletor com o nome.
              if (!e.currentTarget.value) e.currentTarget.removeAttribute("name");
              formulario.current?.requestSubmit();
            }}
            className="h-12 w-full min-w-0 cursor-pointer appearance-none truncate rounded-[14px] border border-borda-padrao bg-fundo-superficie pr-10 pl-11 texto-navegacao text-texto-primario outline-none focus-visible:border-destaque-azul focus-visible:ring-[4px] focus-visible:ring-destaque-azul/15"
          >
            <option value="">{`${rotuloDeTodas} (${total})`}</option>
            {opcoes.map((o) => (
              <option key={o.valor} value={o.valor}>{`${o.nome} (${o.total})`}</option>
            ))}
            {semItem ? <option value={semItem}>{`${semItem} (0)`}</option> : null}
          </select>
          <IconeFigma src="/site/icone-seta-baixo.svg" tamanho={18} className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-texto-secundario" />
        </div>
      </div>
      {Object.entries(manter).map(([n, v]) => (v ? <input key={n} type="hidden" name={n} value={v} /> : null))}
      <noscript>
        <button type="submit" className="h-12 rounded-full border border-borda-forte px-5 texto-botao">
          Filtrar
        </button>
      </noscript>
      <AoCarregarFormulario />
    </Form>
  );
}
