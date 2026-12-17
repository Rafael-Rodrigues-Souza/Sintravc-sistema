import { Skeleton } from "@/components/ui/skeleton";

/** Carregando os Benefícios (E23): título, os seletores e a lista de parceiros. */
export default function CarregandoBeneficios() {
  return (
    <div className="flex flex-col gap-6 px-4 pt-5 pb-12 lg:px-10 lg:pt-8" aria-busy="true" aria-label="Carregando os Benefícios">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="hidden h-6 w-full max-w-[640px] lg:block" />
        </div>
        <Skeleton className="h-11 w-11 shrink-0 rounded-full lg:w-48" />
      </div>
      {/* Os seletores “Mostrar” e “Categoria” (E86). */}
      <div className="flex flex-col gap-3 lg:flex-row">
        <Skeleton className="h-11 w-full rounded-[12px] lg:w-64" />
        <Skeleton className="h-11 w-full rounded-[12px] lg:w-56" />
      </div>
      <div className="flex flex-col gap-3 rounded-[20px] border border-borda-padrao bg-fundo-superficie p-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 py-2">
            <Skeleton className="size-12 shrink-0 rounded-[12px]" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-4 w-3/4" />
            </div>
            <Skeleton className="hidden h-7 w-24 rounded-full md:block" />
            <Skeleton className="size-8 shrink-0 rounded-[8px]" />
          </div>
        ))}
      </div>
    </div>
  );
}
