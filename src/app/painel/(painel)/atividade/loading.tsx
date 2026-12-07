import { Skeleton } from "@/components/ui/skeleton";

/** Carregando a Atividade (E23): o título, os seletores, o período e a lista. */
export default function CarregandoAtividade() {
  return (
    <div className="flex flex-1 flex-col gap-5 px-4 pt-5 pb-12 lg:gap-6 lg:px-10 lg:pt-8" aria-busy="true" aria-label="Carregando a Atividade">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-5 w-full max-w-[640px]" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-16 rounded-[14px]" />
        ))}
      </div>
      <Skeleton className="h-11 w-full rounded-full lg:w-[480px]" />
      <div className="flex flex-col gap-3 rounded-[20px] border border-borda-padrao p-5">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-14 rounded-[14px]" />
        ))}
      </div>
    </div>
  );
}
