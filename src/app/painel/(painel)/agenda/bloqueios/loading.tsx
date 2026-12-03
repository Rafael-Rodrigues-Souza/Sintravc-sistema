import { Skeleton } from "@/components/ui/skeleton";

/** Carregando os bloqueios (E23): o botão e alguns cartões. */
export default function CarregandoBloqueios() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Carregando os bloqueios">
      <Skeleton className="h-11 w-full rounded-full sm:w-48 sm:self-end" />
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-28 w-full rounded-[20px]" />
      ))}
    </div>
  );
}
