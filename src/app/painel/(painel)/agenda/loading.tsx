import { Skeleton } from "@/components/ui/skeleton";

/** Carregando a Agenda (E23): a barra do dia, o filtro e as colunas dos serviços. */
export default function CarregandoAgenda() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Carregando a agenda">
      <div className="flex items-center gap-2">
        <Skeleton className="size-11 rounded-full" />
        <Skeleton className="h-7 flex-1 lg:w-72 lg:flex-none" />
        <Skeleton className="size-11 rounded-full" />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Skeleton className="h-11 w-full rounded-full sm:w-44" />
        <Skeleton className="h-11 w-full rounded-full sm:w-64" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
        {Array.from({ length: 2 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-[20px] border border-borda-padrao bg-fundo-superficie p-4">
            <Skeleton className="h-6 w-1/2" />
            {Array.from({ length: 4 }, (_, j) => (
              <Skeleton key={j} className="h-16 w-full rounded-[14px]" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
