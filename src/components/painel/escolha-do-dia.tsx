"use client";

import * as React from "react";

import { ANO_MINIMO } from "@/lib/datas";
import { cn } from "@/lib/utils";

/** O visual dos campos de escolher data e período (seletor e campo de data), em pílula, com 44 px de toque. */
export const CLASSE_DO_CAMPO_DE_DATA =
  "alvo-toque h-11 min-w-0 rounded-full border border-borda-padrao bg-fundo-superficie px-4 texto-pequeno text-texto-primario outline-none focus-visible:ring-[3px] focus-visible:ring-ring";

/** Um dia ("2026-12-04") completo, de um ano a partir de `ANO_MINIMO`. */
const ehDiaCompleto = (valor: string) => /^\d{4}-\d{2}-\d{2}$/.test(valor) && Number(valor.slice(0, 4)) >= ANO_MINIMO;

/**
 * Escolha de um dia com o calendário do aparelho (`<input type="date">`), sem biblioteca. Segue o tema pelo
 * `color-scheme` do `globals.css`. Avisa `aoEscolher` só com o dia completo: enquanto a pessoa digita o ano
 * (“0002”, “0020”…), nada muda. Quando o `valor` que chega de fora é um dia que o próprio campo mandou desde
 * que ganhou o foco, ele não apaga o que está sendo digitado (a página de uma data do caminho pode chegar no
 * meio do ano); qualquer outro valor (Voltar do navegador, setas) aparece no campo. Ao sair do campo, ele volta
 * ao `valor`. Feito para os Relatórios e para a Agenda (E69, E70).
 */
export function EscolhaDoDia({
  id,
  rotulo,
  rotuloVisivel = false,
  valor,
  min,
  max,
  aoEscolher,
  aoFocar,
  className,
}: {
  id: string;
  rotulo: string;
  /** Mostra o rótulo em cima do campo; sem isso, ele fica só para o leitor de tela. */
  rotuloVisivel?: boolean;
  valor: string;
  min?: string;
  max?: string;
  aoEscolher: (dia: string) => void;
  /** Quando o campo ganha o foco (a Agenda guarda o endereço, para uma escolha ser uma entrada só no histórico). */
  aoFocar?: () => void;
  className?: string;
}) {
  // O que a pessoa está digitando; volta ao `valor` quando ele muda por fora (outro período na tela), mas não
  // com o eco de um dia que o campo mandou (`enviados`, desde o foco).
  const [digitado, setDigitado] = React.useState(valor);
  const [valorAnterior, setValorAnterior] = React.useState(valor);
  const [enviados, setEnviados] = React.useState<string[]>([]);
  if (valor !== valorAnterior) {
    setValorAnterior(valor);
    if (!enviados.includes(valor)) setDigitado(valor);
  }
  return (
    <span className="flex flex-col gap-1.5">
      <label htmlFor={id} className={rotuloVisivel ? "texto-pequeno font-semibold text-texto-primario" : "sr-only"}>
        {rotulo}
      </label>
      <input
        id={id}
        type="date"
        required
        value={digitado}
        min={min ?? `${ANO_MINIMO}-01-01`}
        max={max}
        onFocus={() => aoFocar?.()}
        onBlur={() => {
          setEnviados([]);
          setDigitado(valor);
        }}
        onChange={(e) => {
          const dia = e.target.value;
          setDigitado(dia);
          if (ehDiaCompleto(dia) && (!min || dia >= min) && (!max || dia <= max)) {
            setEnviados((lista) => [...lista, dia]);
            aoEscolher(dia);
          }
        }}
        className={cn(CLASSE_DO_CAMPO_DE_DATA, "w-full sm:w-44", className)}
      />
    </span>
  );
}
