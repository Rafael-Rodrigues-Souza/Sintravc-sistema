import { CalendarDays } from "lucide-react";

/** O vazio da área Agendamentos (E23): ícone, uma frase e, se houver, a ação. Usado na Agenda e nos Relatórios. */
export function Vazio({ frase, children }: { frase: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[20px] border border-dashed border-borda-padrao px-6 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-status-neutro-fundo text-texto-secundario">
        <CalendarDays aria-hidden className="size-6" />
      </span>
      <p className="max-w-[480px] texto-corpo text-texto-secundario">{frase}</p>
      {children}
    </div>
  );
}
