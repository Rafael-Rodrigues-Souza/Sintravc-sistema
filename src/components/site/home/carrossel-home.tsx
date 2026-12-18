"use client";

import Link from "next/link";
import * as React from "react";

import { IconeFigma } from "@/components/icone-figma";
import { SeloCategoria } from "@/components/selo-categoria";
import { useDeslize, vizinhoNaFila } from "@/components/site/deslize";
import { TAMANHO_DA_IMAGEM } from "@/components/site/tamanhos-das-imagens";
import { HOME_PAGINA } from "@/conteudo/site";
import { cn } from "@/lib/utils";

import { alturaMinimaDoCarrossel } from "./altura-do-carrossel";
import type { SeloDoSlide, SlideNaTela } from "./slides";

const t = HOME_PAGINA;

const botaoRedondo =
  "botao-que-levanta alvo-toque flex size-11 shrink-0 items-center justify-center rounded-full border-[1.5px] border-sobre-escuro-borda bg-sobre-escuro-superficie text-texto-invertido outline-none hover:bg-sobre-escuro-chip focus-visible:ring-[3px] focus-visible:ring-destaque-amarelo";

/**
 * Carrossel da Home (E62; visual do E63, “variação 2”): a foto de cada slide ocupa a seção marinha de
 * ponta a ponta, e o texto fica por cima, sobre um degradê marinho forte do lado do texto (embaixo no
 * celular, à esquerda no computador), para qualquer foto ter contraste. A lista “Em destaque” saiu
 * (E63).
 *
 * - Altura da tela (E63): a seção vai do fim do topo (cabeçalho e faixa de comunicado) até quase o
 *   fim da janela, com uma sobra para aparecer o começo da próxima seção (`ALTURA_DO_CARROSSEL`). O topo é medido no navegador (e de novo
 *   quando a janela muda ou a faixa fecha); antes disso, vale a medida do script da moldura (E83). Com mínimo e máximo, para
 *   telas baixas e muito altas. São medidas de layout, não regra: ficam aqui (como no E62).
 * - Troca sozinho a cada `intervaloSegundos` (E80). O relógio recomeça do zero a cada troca, também
 *   depois das setas, dos traços e do deslize. Pausa enquanto o mouse de verdade está em cima, o dedo
 *   está pressionado no carrossel ou o foco do teclado está dentro. Usar o teclado (← e →, ou Enter nas
 *   setas e traços) para a troca de vez, como no padrão do W3C. Não troca sozinho com “reduzir
 *   movimento”. Sem botão Pausar (E63). A troca automática só começa num efeito, depois de ler a
 *   preferência: o servidor e o navegador desenham o mesmo HTML (lição do E58).
 * - Setas e traços (um por slide, o atual mais longo e amarelo; tocar num traço vai ao slide), ← e →
 *   com o foco dentro, e deslize do dedo de lado.
 * - Fotos (E87): as dos outros slides só começam a baixar quando a do primeiro chega (ou falha), para não
 *   disputarem a rede com ela, que é o LCP da Home. O slide que fica ativo antes disso baixa a sua na hora e
 *   não a perde depois.
 */
export function CarrosselHome({
  slides,
  intervaloSegundos,
  modo = "site",
}: {
  slides: SlideNaTela[];
  intervaloSegundos: number;
  /** "previa": no painel, sem trocar sozinho. */
  modo?: "site" | "previa";
}) {
  const [atual, setAtual] = React.useState(0);
  /** A pessoa passou um slide pelo teclado: a troca automática para de vez (E80). */
  const [parouPeloTeclado, setParouPeloTeclado] = React.useState(false);
  /** Mouse de verdade em cima ou dedo pressionado (E80). */
  const [emUso, setEmUso] = React.useState(false);
  const [focoDentro, setFocoDentro] = React.useState(false);
  const [anunciar, setAnunciar] = React.useState(false);
  const [reduzMovimento, setReduzMovimento] = React.useState<boolean | null>(null);
  /** A foto do primeiro slide chegou ou falhou: as outras podem baixar (E87). */
  const [outrasLiberadas, setOutrasLiberadas] = React.useState(false);
  /** Slides que já foram o ativo: a foto deles não some ao sair (ainda esmaecendo), nem baixa de novo. */
  const [jaAtivos, setJaAtivos] = React.useState<ReadonlySet<number>>(() => new Set([0]));
  const primeiraFoto = React.useRef<HTMLImageElement>(null);
  const liberarOutras = React.useCallback(() => setOutrasLiberadas(true), []);
  // A foto pode ter chegado antes de o React assumir a página: aí o onLoad não vem.
  React.useEffect(() => {
    if (primeiraFoto.current?.complete) liberarOutras();
  }, [liberarOutras]);

  const total = slides.length;
  const indice = Math.min(atual, total - 1);
  const varios = total > 1;
  // Guardado durante o render (padrão do React para lembrar algo do render anterior), sem um efeito a mais.
  if (!jaAtivos.has(indice)) setJaAtivos(new Set(jaAtivos).add(indice));

  React.useEffect(() => {
    const consulta = window.matchMedia("(prefers-reduced-motion: reduce)");
    const ler = () => setReduzMovimento(consulta.matches);
    ler();
    consulta.addEventListener("change", ler);
    return () => consulta.removeEventListener("change", ler);
  }, []);

  const trocaSozinho = varios && modo === "site" && reduzMovimento === false && !parouPeloTeclado && !emUso && !focoDentro;

  // Um relógio por slide: cada troca (sozinha ou da pessoa) e cada volta da pausa contam do zero (E80).
  React.useEffect(() => {
    if (!trocaSozinho) return;
    const relogio = window.setTimeout(() => setAtual(vizinhoNaFila(indice, 1, total)), intervaloSegundos * 1000);
    return () => window.clearTimeout(relogio);
  }, [trocaSozinho, indice, total, intervaloSegundos]);

  function irPara(i: number, peloTeclado = false) {
    setAnunciar(true);
    if (peloTeclado) setParouPeloTeclado(true);
    setAtual(i);
  }
  const ir = (passo: -1 | 1, peloTeclado = false) => irPara(vizinhoNaFila(indice, passo, total), peloTeclado);
  const deslize = useDeslize(ir);

  // A altura da tela menos o topo (cabeçalho e faixa), medida no navegador.
  const secao = React.useRef<HTMLElement>(null);
  const [topo, setTopo] = React.useState<number | null>(null);
  // useLayoutEffect: quem chega por um link do site já vê a altura final, sem pulo (E83).
  React.useLayoutEffect(() => {
    const medir = () => {
      if (secao.current) setTopo(Math.round(secao.current.getBoundingClientRect().top + window.scrollY));
    };
    medir();
    // A página muda de altura quando a faixa de comunicado fecha ou a janela muda de tamanho.
    const observador = new ResizeObserver(medir);
    observador.observe(document.documentElement);
    return () => observador.disconnect();
  }, []);

  const controles = varios ? (
    // relative: fica por cima da foto do slide, que é uma camada própria.
    <div className="relative flex items-center gap-3">
      <button type="button" onClick={(e) => ir(-1, e.detail === 0)} aria-label={t.anterior} className={botaoRedondo}>
        <IconeFigma src="/site/icone-seta-esquerda.svg" tamanho={18} className="mov-anda mov-anda-volta" />
      </button>
      <button type="button" onClick={(e) => ir(1, e.detail === 0)} aria-label={t.proximo} className={botaoRedondo}>
        <IconeFigma src="/site/icone-seta-direita.svg" tamanho={18} className="mov-anda" />
      </button>
      <div className="ml-1 flex items-center" data-testid="tracos-carrossel">
        {slides.map((s, i) => (
          <button
            key={s.chave}
            type="button"
            onClick={(e) => irPara(i, e.detail === 0)}
            aria-label={`Ir para o destaque ${i + 1} de ${total}`}
            aria-current={i === indice ? "true" : undefined}
            className="group flex h-11 min-w-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-destaque-amarelo"
          >
            <span
              aria-hidden
              className={cn(
                "h-1.5 rounded-full transition-[width,background-color] duration-(--tempo-painel) motion-reduce:transition-none",
                i === indice ? "w-8 bg-destaque-amarelo" : "w-3 bg-sobre-escuro-inativo group-hover:bg-texto-invertido-sec",
              )}
            />
          </button>
        ))}
      </div>
    </div>
  ) : null;

  return (
    <section
      ref={secao}
      aria-roledescription="carrossel"
      aria-label={t.carrosselRotulo}
      data-testid="carrossel-home"
      // Só depois da hidratação: diz qual preferência de movimento o carrossel leu (os testes esperam por ela).
      data-movimento={reduzMovimento === null ? undefined : reduzMovimento ? "reduzido" : "normal"}
      // O toque simula o mouse: só o mouse de verdade pausa por estar em cima; o dedo, só pressionado (E80).
      onPointerEnter={(e) => e.pointerType === "mouse" && setEmUso(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setEmUso(false)}
      onPointerDown={(e) => e.pointerType === "touch" && setEmUso(true)}
      onPointerUp={(e) => e.pointerType === "touch" && setEmUso(false)}
      onPointerCancel={(e) => e.pointerType === "touch" && setEmUso(false)}
      onFocus={(e) => setFocoDentro(e.target.matches(":focus-visible"))}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocoDentro(false);
      }}
      onKeyDown={(e) => {
        if (!varios || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
        if ((e.target as HTMLElement).closest("input, select, textarea")) return;
        e.preventDefault();
        ir(e.key === "ArrowLeft" ? -1 : 1, true);
      }}
      // Altura da tela menos o topo e uma sobra, para o começo da próxima seção aparecer (E63, ALTURA_DO_CARROSSEL).
      style={{ minHeight: alturaMinimaDoCarrossel(topo) }}
      className="relative isolate flex flex-col overflow-hidden bg-fundo-marinho"
    >
      <div className="conteudo-site flex flex-1 flex-col justify-end gap-6 pt-40 pb-8 sm:pt-56 lg:py-16">
        {/* Slides empilhados no mesmo lugar: a altura é a do maior e nada pula ao trocar. A foto de
            cada um fica atrás de tudo, na seção inteira (o slide não é posicionado). */}
        <div className={cn("grid min-w-0", varios && "touch-pan-y touch-pinch-zoom")} {...(varios ? deslize : {})}>
          {slides.map((s, i) => {
            const ativo = i === indice;
            return (
              <div
                key={s.chave}
                role="group"
                aria-roledescription="slide"
                aria-label={`${i + 1} de ${total}`}
                aria-hidden={!ativo}
                inert={!ativo}
                data-testid="slide-home"
                data-ativo={ativo ? "" : undefined}
                className={cn(
                  // Esmaece um e só depois mostra o outro: os textos ficam no mesmo lugar e não podem se cruzar
                  // (como na faixa de comunicado, E58). Com “reduzir movimento”, troca sem transição.
                  "slide-vivo isolate col-start-1 row-start-1 flex min-w-0 flex-col items-start justify-end gap-4 transition-[opacity,visibility] duration-200 ease-out motion-reduce:delay-0 motion-reduce:duration-0 lg:max-w-[640px] lg:gap-5",
                  ativo ? "opacity-100 delay-200" : "invisible opacity-0",
                )}
              >
                <Slide
                  slide={s}
                  primeiro={i === 0}
                  carregar={ativo || outrasLiberadas || jaAtivos.has(i)}
                  fotoRef={i === 0 ? primeiraFoto : undefined}
                  aoTerminar={i === 0 ? liberarOutras : undefined}
                />
              </div>
            );
          })}
        </div>
        {controles}
        {varios ? (
          <p aria-live={anunciar ? "polite" : "off"} aria-atomic className="sr-only">
            Destaque {indice + 1} de {total}
          </p>
        ) : null}
      </div>
    </section>
  );
}

function Slide({
  slide: s,
  primeiro,
  carregar,
  fotoRef,
  aoTerminar,
}: {
  slide: SlideNaTela;
  primeiro: boolean;
  /** Sem endereço, a foto não baixa (E87). O slide fora da vez fica invisível: não aparece o vazio. */
  carregar: boolean;
  fotoRef?: React.Ref<HTMLImageElement>;
  aoTerminar?: () => void;
}) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- capa da Mídia, do Rádio Chofer ou foto da Chamada; só a primeira carrega logo (LCP) */}
      <img
        ref={fotoRef}
        src={carregar ? s.imagem.url : undefined}
        srcSet={carregar ? s.imagem.srcSet : undefined}
        sizes={TAMANHO_DA_IMAGEM.carrossel}
        onLoad={aoTerminar}
        onError={aoTerminar}
        alt={s.imagem.alt}
        loading={primeiro ? "eager" : "lazy"}
        fetchPriority={primeiro ? "high" : "auto"}
        className="pointer-events-none absolute inset-0 -z-20 size-full object-cover"
      />
      {/* O degradê marinho fica entre a foto (atrás) e o texto: sólido do lado do texto e some do outro. Cada slide tem
          o seu (E83): um só para todos ficaria atrás da foto enquanto o slide esmaece. */}
      <span
        aria-hidden
        className="degrade-do-slide pointer-events-none absolute inset-0 -z-10 bg-gradient-to-t from-fundo-marinho from-40% via-fundo-marinho/85 via-60% to-fundo-marinho/5 lg:bg-gradient-to-r lg:from-30% lg:via-fundo-marinho/80 lg:via-50% lg:to-transparent lg:to-80%"
      />
      {s.selos.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {s.selos.map((selo) => (
            <Selo key={selo.texto} selo={selo} />
          ))}
        </div>
      ) : null}
      <h2 className="texto-manchete-mobile text-balance [overflow-wrap:anywhere] text-texto-invertido lg:texto-manchete">{s.titulo}</h2>
      {s.resumo ? <p className="line-clamp-3 max-w-[520px] texto-corpo text-texto-invertido-sec lg:texto-corpo-grande">{s.resumo}</p> : null}
      <div className="flex w-full flex-col gap-3 pt-1 sm:w-auto sm:flex-row sm:flex-wrap">
        <Acoes slide={s} />
      </div>
    </>
  );
}

function Acoes({ slide }: { slide: SlideNaTela }) {
  return slide.acoes.map((a) => {
    const classe = cn(
      "botao-que-levanta alvo-toque inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 texto-botao whitespace-nowrap outline-none focus-visible:ring-[3px] focus-visible:ring-destaque-amarelo focus-visible:ring-offset-2 focus-visible:ring-offset-fundo-marinho",
      a.principal
        ? "bg-destaque-amarelo text-destaque-amarelo-texto hover:brightness-95"
        : "border-[1.5px] border-sobre-escuro-borda bg-sobre-escuro-superficie text-texto-invertido hover:bg-sobre-escuro-chip",
    );
    if (a.externo) {
      return (
        <a key={a.rotulo} href={a.href} target="_blank" rel="noopener noreferrer" className={classe}>
          <IconeFigma src="/site/icone-whatsapp.svg" tamanho={18} />
          {a.rotulo}
          <span className="sr-only"> (abre o WhatsApp)</span>
        </a>
      );
    }
    return (
      <Link key={a.rotulo} href={a.href} className={classe}>
        {a.tocar ? <IconeTocar pequeno /> : null}
        {a.rotulo}
        {a.principal ? <span className="sr-only">: {slide.titulo}</span> : null}
      </Link>
    );
  });
}

function Selo({ selo }: { selo: SeloDoSlide }) {
  // O contorno claro faz o selo marinho aparecer sobre o fundo marinho (E63).
  if (selo.tom === "categoria") return <SeloCategoria nome={selo.texto} cor={selo.cor ?? "azul"} className="ring-1 ring-sobre-escuro-borda" />;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 texto-selo",
        selo.tom === "amarelo" && "bg-destaque-amarelo text-destaque-amarelo-texto",
        selo.tom === "escuro" && "bg-sobre-escuro-chip text-texto-invertido",
        selo.tom === "ao-vivo" && "bg-sobre-escuro-chip text-texto-invertido",
      )}
    >
      {selo.tom === "ao-vivo" ? <span aria-hidden className="size-2 rounded-full bg-sobre-escuro-ao-vivo motion-safe:animate-pulse" /> : null}
      {selo.texto}
    </span>
  );
}

function IconeTocar({ pequeno = false }: { pequeno?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={pequeno ? "size-3.5" : "size-[18px]"} fill="currentColor">
      <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.6-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" />
    </svg>
  );
}
