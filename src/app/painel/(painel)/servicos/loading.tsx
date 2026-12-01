import { Skeleton } from "@/components/ui/skeleton";

/** Carregando os Serviços (E23): título e os cartões dos serviços. */
export default function CarregandoServicos() {
  return (
    <div className="flex flex-col gap-6 px-4 pt-5 pb-12 lg:px-10 lg:pt-8" aria-busy="true" aria-label="Carregando os Serviços">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-6 w-full max-w-[640px]" />
        </div>
        <Skeleton className="h-11 w-11 shrink-0 rounded-full lg:w-44" />
      </div>
      <div className="flex flex-col gap-4 lg:max-w-[880px]">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex items-start gap-4 rounded-[20px] border border-borda-padrao bg-fundo-superficie p-5">
            <Skeleton className="size-11 shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-6 w-2/3 rounded-full" />
            </div>
            <Skeleton className="hidden h-11 w-28 rounded-full md:block" />
          </div>
        ))}
      </div>
    </div>
  );
}
