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
 * (“0002”, “0020”…), nada muda. Feito para os Relatórios e para a Agenda.
 */
export function EscolhaDoDia({
  id,
  rotulo,
  rotuloVisivel = false,
  valor,
  min,
  max,
  aoEscolher,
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
  className?: string;
}) {
  // O que a pessoa está digitando; volta ao `valor` quando ele muda por fora (outro período na tela).
  const [digitado, setDigitado] = React.useState(valor);
  const [valorAnterior, setValorAnterior] = React.useState(valor);
  if (valor !== valorAnterior) {
    setValorAnterior(valor);
    setDigitado(valor);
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
        onChange={(e) => {
          const dia = e.target.value;
          setDigitado(dia);
          if (ehDiaCompleto(dia) && (!min || dia >= min) && (!max || dia <= max)) aoEscolher(dia);
        }}
        className={cn(CLASSE_DO_CAMPO_DE_DATA, "w-full sm:w-44", className)}
      />
    </span>
  );
}
