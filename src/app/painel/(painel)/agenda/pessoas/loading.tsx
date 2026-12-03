import { Skeleton } from "@/components/ui/skeleton";

/** Carregando as pessoas atendidas (E23): a busca e alguns cartões. */
export default function CarregandoPessoas() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Carregando as pessoas atendidas">
      <div className="flex flex-col gap-3 lg:flex-row lg:justify-between">
        <Skeleton className="h-[52px] w-full rounded-[14px] lg:w-[420px]" />
        <Skeleton className="h-11 w-full rounded-full lg:w-48" />
      </div>
      <div className="flex flex-col gap-3">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-20 w-full rounded-[20px]" />
        ))}
      </div>
    </div>
  );
}
