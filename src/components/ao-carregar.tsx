"use client";

import { useLinkStatus } from "next/link";
import { useFormStatus } from "react-dom";

/**
 * Dentro de um <Link> ou de um <Form>: enquanto a página nova não chega, o link ou o formulário esmaece
 * (`globals.css`, “data-carregando”; E83). Segue a espera de verdade: página já carregada não mostra nada.
 */
export function AoCarregarLink() {
  return useLinkStatus().pending ? <span hidden data-carregando /> : null;
}

export function AoCarregarFormulario() {
  return useFormStatus().pending ? <span hidden data-carregando /> : null;
}
