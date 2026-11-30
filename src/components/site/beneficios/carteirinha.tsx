import { Logo } from "@/components/marca/logo";
import { BENEFICIOS_PAGINA } from "@/conteudo/site";

/**
 * A carteirinha do topo de Benefícios (Figma 59:1563): só ilustração, em CSS, com dados de exemplo.
 * Não há carteirinha digital válida (RN40): a legenda visível diz que o passe físico é o documento
 * (CA-US07.2). O cartão em si é decorativo; o leitor de tela lê só a legenda.
 */
export function Carteirinha() {
  const t = BENEFICIOS_PAGINA.carteirinha;
  return (
    <figure className="flex flex-col items-center gap-4 lg:items-stretch" data-testid="carteirinha">
      <div aria-hidden className="relative mx-auto w-full max-w-[420px] pt-6 pr-6 lg:max-w-[440px]">
        <div className="absolute top-0 right-0 bottom-6 left-10 rotate-[6deg] rounded-[24px] bg-destaque-amarelo" />
        <div className="relative flex aspect-[1.6] -rotate-[4deg] flex-col justify-between overflow-hidden rounded-[22px] border border-sobre-escuro-borda bg-gradient-to-br from-destaque-azul to-fundo-marinho-profundo p-5 text-texto-invertido shadow-[0_24px_48px_rgb(0_0_0/0.35)] sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <Logo sempreBranca href={null} alt="" className="h-9 sm:h-11" />
            <span className="rounded-full bg-destaque-amarelo px-3 py-1 texto-etiqueta text-destaque-amarelo-texto uppercase">{t.selo}</span>
          </div>
          <span className="h-7 w-10 rounded-[6px] bg-sobre-escuro-borda sm:h-8 sm:w-11" />
          <div className="flex flex-col gap-1">
            <span className="texto-titulo-card">{t.nome}</span>
            <span className="texto-pequeno text-texto-invertido-sec">{t.matricula}</span>
          </div>
        </div>
      </div>
      <figcaption className="flex max-w-[420px] items-start gap-2 self-center rounded-[12px] bg-sobre-escuro-superficie px-4 py-3 texto-pequeno text-texto-invertido lg:self-start">
        {t.legenda}
      </figcaption>
    </figure>
  );
}
