import { numeroEmTexto } from "@/lib/agenda/relatorio/tipos";
import { cn } from "@/lib/utils";

type Barra = { chave: string; rotulo: string; total: number };

/**
 * Atendimentos realizados por dia ou por mês (Figma 216:34990), em HTML e CSS (sem biblioteca, E69).
 * Só a partir do tablet deitado (lg): abaixo dele a tela segue o mobile, sem gráfico. As barras ocupam a
 * largura toda, então nunca rolam de lado. Para o leitor de tela, uma tabela escondida com os mesmos números.
 */
export function GraficoRealizados({
  barras,
  agrupamento,
  hoje,
  emAndamento,
}: {
  barras: Barra[];
  agrupamento: "dia" | "mes";
  hoje: string;
  emAndamento: boolean;
}) {
  const maior = Math.max(1, ...barras.map((b) => b.total));
  const titulo = agrupamento === "dia" ? "Atendimentos realizados por dia" : "Atendimentos realizados por mês";
  const atual = agrupamento === "dia" ? hoje : hoje.slice(0, 7);
  const futuras = barras.filter((b) => b.chave > atual);

  return (
    <figure className="hidden flex-col gap-4 rounded-[20px] border border-borda-padrao bg-fundo-superficie p-6 lg:flex" aria-labelledby="grafico-titulo">
      <div className="flex items-center justify-between gap-4">
        <h3 id="grafico-titulo" className="texto-titulo-card text-texto-primario">
          {titulo}
        </h3>
        <ul aria-hidden className="flex items-center gap-4 texto-pequeno text-texto-secundario">
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-destaque-azul" />
            Realizados
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-borda-padrao" />
            {agrupamento === "dia" ? "Dias sem atendimento" : "Meses sem atendimento"}
          </li>
        </ul>
      </div>

      <div aria-hidden className="flex h-48 items-end gap-1">
        {barras.map((b) => {
          const ehAtual = emAndamento && b.chave === atual;
          return (
            <div key={b.chave} className="flex h-full min-w-0 flex-1 flex-col items-center gap-1" title={`${b.rotulo}: ${b.total}`}>
              {/* O número fica numa linha própria em cima; a barra cresce no que sobra, sem empurrar o número. */}
              <span className="flex min-h-0 w-full flex-1 flex-col items-center justify-end gap-1">
                {b.total > 0 ? <span className="texto-etiqueta text-texto-secundario tabular-nums">{b.total}</span> : null}
                <span
                  className={cn(
                    "w-full max-w-8 shrink-0 rounded-t-[4px]",
                    b.total === 0 ? "h-1 bg-borda-padrao" : ehAtual ? "bg-destaque-azul-suave ring-1 ring-destaque-azul ring-inset" : "bg-destaque-azul",
                  )}
                  style={b.total > 0 ? { height: `calc(${Math.max(3, (b.total / maior) * 100)}% - 1.25rem)` } : undefined}
                />
              </span>
            </div>
          );
        })}
      </div>
      <div aria-hidden className="-mt-2 flex gap-1">
        {barras.map((b) => (
          <span
            key={b.chave}
            className={cn(
              "min-w-0 flex-1 truncate text-center texto-etiqueta tabular-nums",
              emAndamento && b.chave === atual ? "font-bold text-texto-primario" : "text-texto-terciario",
            )}
          >
            {b.rotulo}
          </span>
        ))}
      </div>

      {emAndamento ? (
        <figcaption className="texto-pequeno text-texto-terciario">
          {agrupamento === "dia" ? `Hoje (${hoje.slice(8, 10)}/${hoje.slice(5, 7)}) ainda está em andamento.` : "Este mês ainda está em andamento."}
          {futuras.length > 0 ? ` ${futuras.length === 1 ? "O último" : `Os últimos ${futuras.length}`} ainda sem dados.` : ""}
        </figcaption>
      ) : null}

      <div className="sr-only">
      <table>
        <caption>{titulo}</caption>
        <thead>
          <tr>
            <th scope="col">{agrupamento === "dia" ? "Dia" : "Mês"}</th>
            <th scope="col">Realizados</th>
          </tr>
        </thead>
        <tbody>
          {barras.map((b) => (
            <tr key={b.chave}>
              <th scope="row">{agrupamento === "dia" ? `${b.chave.slice(8, 10)}/${b.chave.slice(5, 7)}` : `${b.rotulo}/${b.chave.slice(0, 4)}`}</th>
              <td>{numeroEmTexto(b.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}
