import { Skeleton } from "@/components/ui/skeleton";

/** Carregando as Configurações (E23): título, abas e um cartão. */
export default function CarregandoConfiguracoes() {
  return (
    <div className="flex flex-col gap-6 px-4 pt-5 pb-12 lg:px-10 lg:pt-8" aria-busy="true" aria-label="Carregando as Configurações">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="hidden h-6 w-full max-w-[560px] lg:block" />
      </div>
      <div className="flex gap-6 overflow-hidden border-b border-borda-padrao pb-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-6 w-24 shrink-0" />
        ))}
      </div>
      <div className="flex flex-col gap-4 rounded-[20px] border border-borda-padrao bg-fundo-superficie p-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 py-1">
            <Skeleton className="h-7 w-32 rounded-full" />
            <Skeleton className="h-5 flex-1" />
            <Skeleton className="size-9 shrink-0 rounded-[10px]" />
          </div>
        ))}
      </div>
    </div>
  );
}
