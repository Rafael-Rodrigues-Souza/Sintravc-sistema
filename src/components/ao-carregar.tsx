"use client";

import { useLinkStatus } from "next/link";
import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";

/**
 * Dentro de um <Link> ou de um <Form>: enquanto a página nova não chega, o link ou o formulário esmaece
 * (`globals.css`, “data-carregando”; E83). Segue a espera de verdade: página já carregada não mostra nada.
 */
export function AoCarregarLink() {
  return useLinkStatus().pending ? <span hidden data-carregando /> : null;
}

/** `trocando`: a espera de um seletor do formulário, que troca o endereço sem enviar (E97). */
export function AoCarregarFormulario({ trocando = false }: { trocando?: boolean }) {
  const { pending } = useFormStatus();
  return pending || trocando ? <span hidden data-carregando /> : null;
}

/** O mesmo atraso do `--atraso-espera` (`globals.css`): a espera que acaba antes disso não aparece. */
export const ATRASO_DA_ESPERA_MS = 100;

/** Para a espera que não é de um link nem de um formulário (uma transição, uma server action): fica verdadeiro só depois do atraso. */
export function useEsperaVisivel(esperando: boolean) {
  const [passou, setPassou] = useState(false);
  useEffect(() => {
    if (!esperando) return;
    const relogio = setTimeout(() => setPassou(true), ATRASO_DA_ESPERA_MS);
    return () => {
      clearTimeout(relogio);
      setPassou(false);
    };
  }, [esperando]);
  return esperando && passou;
}
