import { Skeleton } from "@/components/ui/skeleton";

/** Carregando os Relatórios (E23): a barra do período, os quatro números, o gráfico e as tabelas. */
export default function CarregandoRelatorios() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Carregando os relatórios">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <Skeleton className="h-11 w-full rounded-full lg:w-80" />
        <Skeleton className="h-11 w-full rounded-full lg:w-64" />
        <Skeleton className="h-11 w-full rounded-full lg:w-56" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-[20px]" />
        ))}
      </div>
      <Skeleton className="hidden h-64 rounded-[20px] lg:block" />
      <Skeleton className="h-56 rounded-[20px]" />
      <Skeleton className="h-72 rounded-[20px]" />
    </div>
  );
}
