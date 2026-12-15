import { Minus, Plus } from "lucide-react";

import { TextoDoSite } from "@/components/site/texto-do-site";

/**
 * Perguntas frequentes (Figma 59:1893): `<details>`/`<summary>` nativos. Abrem com o clique, o toque,
 * Enter e Espaço, funcionam sem JavaScript, e o leitor de tela diz se estão abertas ou fechadas. A
 * primeira vem aberta, como no Figma.
 */
export function Duvidas({ perguntas }: { perguntas: readonly { pergunta: string; resposta: string }[] }) {
  return (
    <div className="flex flex-col rounded-[20px] border border-borda-padrao bg-fundo-superficie px-5 lg:px-7">
      {perguntas.map((p, i) => (
        <details key={p.pergunta} open={i === 0} className="group detalhe-suave border-t border-borda-padrao first:border-t-0">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-[8px] py-5 texto-titulo-card-pequeno text-texto-primario outline-none focus-visible:ring-[3px] focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            {p.pergunta}
            <span
              aria-hidden
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-destaque-azul-suave text-destaque-azul group-open:bg-destaque-amarelo group-open:text-destaque-amarelo-texto"
            >
              <Plus className="size-4 group-open:hidden" />
              <Minus className="hidden size-4 group-open:block" />
            </span>
          </summary>
          <p className="pb-5 texto-pequeno text-texto-secundario">
            <TextoDoSite texto={p.resposta} />
          </p>
        </details>
      ))}
    </div>
  );
}
