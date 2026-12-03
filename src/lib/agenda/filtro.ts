import { z } from "zod";

/**
 * O filtro da agenda (RN21, E67): os serviços em que a pessoa é responsável, todos ou um serviço.
 * Fica salvo por pessoa em `pessoa_equipe.filtro_agenda`. Sem nada salvo, vale o padrão do perfil.
 */
export type FiltroAgenda = { tipo: "meus" } | { tipo: "todos" } | { tipo: "servico"; servicoId: string };

export const esquemaFiltroAgenda: z.ZodType<FiltroAgenda> = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("meus") }),
  z.object({ tipo: z.literal("todos") }),
  z.object({ tipo: z.literal("servico"), servicoId: z.uuid() }),
]);

export const FILTRO_MEUS: FiltroAgenda = { tipo: "meus" };
export const FILTRO_TODOS: FiltroAgenda = { tipo: "todos" };

/** O filtro como valor de um `<select>` nativo: "meus", "todos" ou o id do serviço. */
export const valorDoFiltro = (filtro: FiltroAgenda): string => (filtro.tipo === "servico" ? filtro.servicoId : filtro.tipo);

/** O contrário de `valorDoFiltro`. */
export const filtroDoValor = (valor: string): FiltroAgenda =>
  valor === "meus" ? FILTRO_MEUS : valor === "todos" ? FILTRO_TODOS : { tipo: "servico", servicoId: valor };

/** Se o serviço entra na agenda com este filtro. */
export function servicoNoFiltro(filtro: FiltroAgenda, servico: { id: string; meu: boolean }): boolean {
  switch (filtro.tipo) {
    case "todos":
      return true;
    case "meus":
      return servico.meu;
    case "servico":
      return servico.id === filtro.servicoId;
  }
}
