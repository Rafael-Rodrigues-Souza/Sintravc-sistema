import { Skeleton } from "@/components/ui/skeleton";

/** Enquanto o resumo carrega (E23): o desenho dos blocos, sem números. */
export function EsqueletoDaVisaoGeral() {
  return (
    <div aria-busy="true" aria-label="Carregando a Visão geral" className="flex flex-col gap-5 lg:gap-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-[20px] lg:h-40" />
        ))}
      </div>
      <div className="grid gap-5 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <Skeleton className="h-72 rounded-[20px]" />
        <Skeleton className="h-72 rounded-[20px]" />
      </div>
    </div>
  );
}
