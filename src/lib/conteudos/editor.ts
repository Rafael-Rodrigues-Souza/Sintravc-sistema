import type { TipoDeConteudo } from "./tipo-do-conteudo";

/** Sem banco: serve também no navegador (o Abrir da Atividade, E73). */

/** Prefixo da ação na Atividade e dono na `midia_uso`: "noticia" ou "documento". */
export function familiaDo(tipo: TipoDeConteudo): "noticia" | "documento" {
  return tipo === "noticia" ? "noticia" : "documento";
}

/** Endereço do editor no painel. */
export function editorDo(tipo: TipoDeConteudo, id: string): string {
  return `/painel/conteudos/${familiaDo(tipo)}/${id}`;
}
