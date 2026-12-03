import type { EstadoDoAgendamento } from "@/lib/agenda/leitura";
import { cn } from "@/lib/utils";

export const NOME_DO_ESTADO: Record<EstadoDoAgendamento, string> = {
  confirmado: "Confirmado",
  concluido: "Concluído",
  faltou: "Faltou",
  cancelado: "Cancelado",
  pendente_registro: "Pendente",
};

/** O selo do estado do atendimento, com a mesma cor na agenda, no detalhe e na pessoa atendida. */
export function SeloDoEstado({ estado }: { estado: EstadoDoAgendamento }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 texto-pequeno font-semibold whitespace-nowrap",
        estado === "confirmado" && "bg-status-sucesso-fundo text-status-sucesso-texto",
        estado === "concluido" && "bg-status-neutro-fundo text-status-neutro-texto",
        (estado === "faltou" || estado === "pendente_registro") && "bg-status-aviso-fundo text-status-aviso-texto",
        estado === "cancelado" && "bg-status-perigo-fundo text-status-perigo-texto",
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {NOME_DO_ESTADO[estado]}
    </span>
  );
}
