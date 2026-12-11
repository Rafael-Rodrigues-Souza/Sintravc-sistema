import { notFound } from "next/navigation";

/**
 * Endereço que não existe dentro de /painel (#63). Sem esta rota, o Next mostraria a 404 da raiz, com a
 * moldura do site; com ela, o notFound() cai no not-found.tsx do grupo, dentro do layout do painel.
 */
export default function EnderecoInexistente() {
  notFound();
}
