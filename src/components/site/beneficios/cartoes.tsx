import { BadgeCheck, CircleCheck, Clock, ExternalLink, MapPin } from "lucide-react";

import { IconeDoServico } from "@/components/icone-do-servico";
import { TAMANHO_DA_IMAGEM } from "@/components/site/tamanhos-das-imagens";
import { TextoDoSite } from "@/components/site/texto-do-site";
import { BENEFICIOS_PAGINA } from "@/conteudo/site";
import type { ParceiroDoSite } from "@/lib/parceiros/site";
import type { ServicoDoSite } from "@/lib/servicos/site";
import { cn } from "@/lib/utils";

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

/** “Como usar”, embaixo do serviço e do parceiro: o mesmo bloco nos dois cartões. */
function ComoUsar({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-auto flex gap-2.5 border-t border-borda-padrao pt-4">
      <CircleCheck aria-hidden className="mt-0.5 size-[18px] shrink-0 text-destaque-azul" />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="texto-etiqueta text-texto-terciario uppercase">{BENEFICIOS_PAGINA.servicos.comoUsar}</p>
        <p className="texto-pequeno break-words text-texto-primario">{children}</p>
      </div>
    </div>
  );
}

/**
 * Serviço do próprio sindicato, vindo do cadastro (E66): ícone, nome, descrição e, no rodapé, o local
 * e os horários (no lugar do “Como usar”). O indisponível continua na lista com o selo curto, sem
 * caixa alta e numa linha (E64).
 */
export function CartaoServico({ servico }: { servico: ServicoDoSite }) {
  const temRodape = Boolean(servico.local) || servico.horarios.length > 0;
  return (
    <Cartao id={`servico-${servico.id}`}>
      <div className="flex items-start justify-between gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-[12px] bg-destaque-azul-suave text-destaque-azul">
          <IconeDoServico nome={servico.icone} className="size-[22px]" />
        </span>
        {servico.indisponivel ? (
          <span className="shrink-0 rounded-full bg-status-neutro-fundo px-3 py-1 texto-rotulo whitespace-nowrap text-status-neutro-texto">
            {BENEFICIOS_PAGINA.servicos.indisponivel}
          </span>
        ) : null}
      </div>
      <h3 className="texto-titulo-card break-words text-texto-primario">{servico.nome}</h3>
      {servico.descricao ? (
        <p className="texto-pequeno break-words whitespace-pre-line text-texto-secundario">
          <TextoDoSite texto={servico.descricao} />
        </p>
      ) : null}
      {temRodape ? (
        <dl className="mt-auto flex flex-col gap-2.5 border-t border-borda-padrao pt-4 texto-pequeno text-texto-primario">
          {servico.local ? (
            <div className="flex gap-2.5">
              <dt className="mt-0.5 shrink-0">
                <MapPin aria-hidden className="size-[18px] text-destaque-azul" />
                <span className="sr-only">Local</span>
              </dt>
              <dd className="min-w-0 break-words">
                <TextoDoSite texto={servico.local} />
              </dd>
            </div>
          ) : null}
          {servico.horarios.length > 0 ? (
            <div className="flex gap-2.5">
              <dt className="mt-0.5 shrink-0">
                <Clock aria-hidden className="size-[18px] text-destaque-azul" />
                <span className="sr-only">Horários</span>
              </dt>
              <dd className="flex min-w-0 flex-col gap-0.5">
                {servico.horarios.map((h) => (
                  <span key={h}>{h}</span>
                ))}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </Cartao>
  );
}

/** Parceiro com desconto (CA-US07.1: logo, desconto e regras de uso). */
export function CartaoParceiro({ parceiro }: { parceiro: ParceiroDoSite }) {
  return (
    <Cartao id={`parceiro-${parceiro.id}`}>
      <div className="flex items-start justify-between gap-3">
        {/* Logos de terceiros são feitos para fundo claro: a placa fica branca nos dois temas, para o logo não sumir no escuro (design.md). */}
        <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-borda-padrao bg-white">
          {parceiro.logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- logo da Mídia (R2/MinIO)
            <img src={parceiro.logo.url} srcSet={parceiro.logo.srcSet} sizes={TAMANHO_DA_IMAGEM.logoDoParceiro} alt={`Logo de ${parceiro.nome}`} loading="lazy" className="size-full object-contain p-1.5" />
          ) : (
            <BadgeCheck aria-hidden className="size-6 text-destaque-azul" />
          )}
        </span>
        {parceiro.desconto ? (
          // Os dois selos (“20% de desconto” e “Desconto exclusivo”) iguais: caixa normal, uma linha (E64).
          <span className="shrink-0 rounded-full bg-destaque-amarelo px-4 py-1.5 texto-rotulo whitespace-nowrap text-destaque-amarelo-texto">
            {parceiro.desconto}
          </span>
        ) : null}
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
              <ExternalLink aria-hidden className="mov-anda mov-anda-diagonal size-4 shrink-0" />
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
      {parceiro.comoUsar ? <ComoUsar>{parceiro.comoUsar}</ComoUsar> : null}
    </Cartao>
  );
}
