import { BadgeCheck, Bus, CircleCheck, ExternalLink, MapPin, Scale, Scissors, Stethoscope, type LucideIcon } from "lucide-react";

import { TextoDoSite } from "@/components/site/texto-do-site";
import { BENEFICIOS_PAGINA, type ServicoDoSindicato } from "@/conteudo/site";
import type { ParceiroDoSite } from "@/lib/parceiros/site";
import { cn } from "@/lib/utils";

const ICONES: Record<ServicoDoSindicato["slug"], LucideIcon> = {
  juridico: Scale,
  exames: Stethoscope,
  "salao-feminino": Scissors,
  "salao-masculino": Scissors,
  "passe-livre": Bus,
};

/**
 * Cartão base dos benefícios (Figma 59:1609, 59:1759): borda, sem sombra (design.md). A âncora
 * (`#servico-…`, `#parceiro-…`) leva até ele, e o destino da âncora ganha o contorno azul.
 */
function Cartao({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <li
      id={id}
      tabIndex={-1}
      className={cn(
        "flex scroll-mt-28 flex-col gap-4 rounded-[20px] border border-borda-padrao bg-fundo-superficie p-6 outline-none",
        "target:border-destaque-azul target:ring-[3px] target:ring-destaque-azul/25 focus-visible:ring-[3px] focus-visible:ring-ring",
      )}
    >
      {children}
    </li>
  );
}

function ComoUsar({ texto }: { texto: string }) {
  return (
    <div className="mt-auto flex gap-2.5 border-t border-borda-padrao pt-4">
      <CircleCheck aria-hidden className="mt-0.5 size-[18px] shrink-0 text-destaque-azul" />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="texto-etiqueta text-texto-terciario uppercase">{BENEFICIOS_PAGINA.servicos.comoUsar}</p>
        <p className="texto-pequeno break-words text-texto-primario">
          <TextoDoSite texto={texto} />
        </p>
      </div>
    </div>
  );
}

/** Serviço do próprio sindicato (texto fixo, E64). */
export function CartaoServico({ servico }: { servico: ServicoDoSindicato }) {
  const Icone = ICONES[servico.slug];
  return (
    <Cartao id={`servico-${servico.slug}`}>
      <div className="flex items-start justify-between gap-3">
        <span className="flex size-12 items-center justify-center rounded-[12px] bg-destaque-azul-suave text-destaque-azul">
          <Icone aria-hidden className="size-[22px]" />
        </span>
        {servico.indisponivel ? (
          <span className="rounded-full bg-status-neutro-fundo px-3 py-1 texto-etiqueta text-status-neutro-texto uppercase">
            {BENEFICIOS_PAGINA.servicos.indisponivel}
          </span>
        ) : null}
      </div>
      <h3 className="texto-titulo-card text-texto-primario">{servico.nome}</h3>
      <p className="texto-pequeno text-texto-secundario">
        <TextoDoSite texto={servico.descricao} />
      </p>
      <ComoUsar texto={servico.comoUsar} />
    </Cartao>
  );
}

/** Parceiro com desconto (CA-US07.1: logo, desconto e regras de uso). */
export function CartaoParceiro({ parceiro }: { parceiro: ParceiroDoSite }) {
  const t = BENEFICIOS_PAGINA.parceiros;
  return (
    <Cartao id={`parceiro-${parceiro.id}`}>
      <div className="flex items-start justify-between gap-3">
        {/* Logos de terceiros são feitos para fundo claro: a placa fica branca nos dois temas, para o logo não sumir no escuro (design.md). */}
        <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-borda-padrao bg-white">
          {parceiro.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- logo da Mídia (R2/MinIO)
            <img src={parceiro.logoUrl} alt={`Logo de ${parceiro.nome}`} loading="lazy" className="size-full object-contain p-1.5" />
          ) : (
            <BadgeCheck aria-hidden className="size-6 text-destaque-azul" />
          )}
        </span>
        <span className="rounded-full bg-destaque-amarelo px-3 py-1 text-right texto-etiqueta text-destaque-amarelo-texto uppercase">
          {parceiro.descontoPct}% de desconto
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="texto-titulo-card break-words text-texto-primario">{parceiro.nome}</h3>
        <p className="texto-pequeno text-texto-terciario">{[parceiro.categoriaNome, parceiro.publico].filter(Boolean).join(" · ")}</p>
      </div>
      {parceiro.descricao ? <p className="texto-pequeno break-words text-texto-secundario">{parceiro.descricao}</p> : null}
      {parceiro.enderecoOuSite ? (
        <p className="flex items-start gap-2 texto-pequeno break-words text-texto-secundario">
          {parceiro.site ? (
            <a
              href={parceiro.site}
              target="_blank"
              rel="noopener noreferrer"
              className="alvo-toque inline-flex items-center gap-1.5 font-semibold text-destaque-azul underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              <ExternalLink aria-hidden className="size-4 shrink-0" />
              <span className="break-all">{parceiro.enderecoOuSite.replace(/^https?:\/\//, "")}</span>
              <span className="sr-only">(abre em nova aba)</span>
            </a>
          ) : (
            <>
              <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-texto-terciario" />
              {parceiro.enderecoOuSite}
            </>
          )}
        </p>
      ) : null}
      {parceiro.comoUsar || parceiro.validoAte ? (
        <div className="mt-auto flex gap-2.5 border-t border-borda-padrao pt-4">
          <CircleCheck aria-hidden className="mt-0.5 size-[18px] shrink-0 text-destaque-azul" />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="texto-etiqueta text-texto-terciario uppercase">{t.comoUsar}</p>
            {parceiro.comoUsar ? <p className="texto-pequeno break-words text-texto-primario">{parceiro.comoUsar}</p> : null}
            {parceiro.validoAte ? (
              <p className="texto-pequeno text-texto-secundario">
                {t.validoAte} {parceiro.validoAte}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </Cartao>
  );
}
