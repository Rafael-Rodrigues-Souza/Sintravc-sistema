import { Gift } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { IconeFigma } from "@/components/icone-figma";
import { AbasSindicato } from "@/components/site/abas-sindicato";
import { Carteirinha } from "@/components/site/beneficios/carteirinha";
import { CartaoParceiro, CartaoServico } from "@/components/site/beneficios/cartoes";
import { Duvidas } from "@/components/site/beneficios/duvidas";
import { FilieSe } from "@/components/site/filie-se";
import { LINKS } from "@/components/site/navegacao";
import { CabecalhoDeSecao, Eyebrow, TopoComFoto } from "@/components/site/partes-da-pagina";
import { SeletorDeFiltro } from "@/components/site/seletor-de-filtro";
import { TextoDoSite } from "@/components/site/texto-do-site";
import { Button } from "@/components/ui/button";
import { BENEFICIOS_PAGINA } from "@/conteudo/site";
import { lerConfigSite } from "@/lib/config-site";
import { linkFiliacao, linkWhatsApp } from "@/lib/config-site/links";
import { parceirosDoSite } from "@/lib/parceiros/site";
import { servicosDoSite } from "@/lib/servicos/site";
import { metadadosDaPagina } from "@/lib/site/metadados";

export const metadata: Metadata = metadadosDaPagina({ titulo: "Benefícios", descricao: "Os serviços do sindicato e os descontos em empresas parceiras para quem é associado do SINTRAVC.", caminho: "/sindicato/beneficios" });

const dois = (n: number) => String(n).padStart(2, "0");

/**
 * Sindicato › Benefícios (Figma 59:1455 / 59:2002; RF03, US07, E64): a carteirinha só ilustrativa
 * (RN40), os serviços do sindicato (do cadastro, E66; a seção some sem nenhum no site), os parceiros
 * no site agora (o site segue o relógio) com o seletor de categoria, o passo a passo, as perguntas
 * frequentes e o Filie-se. `?categoria=<slug>` filtra os parceiros.
 */
export default async function PaginaBeneficios({ searchParams }: { searchParams: Promise<{ categoria?: string | string[] }> }) {
  const pedido = await searchParams;
  const bruto = (Array.isArray(pedido.categoria) ? pedido.categoria[0] : pedido.categoria)?.trim().toLowerCase() ?? "";
  const categoria = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(bruto) ? bruto : null;
  const [config, parceiros, servicos] = await Promise.all([lerConfigSite(), parceirosDoSite(categoria), servicosDoSite()]);
  const t = BENEFICIOS_PAGINA;
  const whatsapp = linkWhatsApp(config.contato.whatsappRecepcao);

  return (
    <>
      <TopoComFoto
        migalhas={[{ rotulo: "Início", href: "/" }, { rotulo: "Sindicato" }, { rotulo: "Benefícios" }]}
        eyebrow={t.hero.eyebrow}
        titulo={t.hero.titulo}
        texto={t.hero.texto}
        ilustracao={<Carteirinha />}
        acoes={
          <>
            <Button asChild className="botao-que-levanta">
              <a href={linkFiliacao(config)} target="_blank" rel="noopener noreferrer">
                <IconeFigma src="/site/icone-whatsapp.svg" tamanho={18} />
                Filiar-se pelo WhatsApp
                <span className="sr-only">(abre em nova aba)</span>
              </a>
            </Button>
            <Button asChild variant="sobre-escuro" className="botao-que-levanta">
              <a href="#duvidas">
                <IconeFigma src="/site/icone-conversa.svg" tamanho={18} />
                {t.hero.tirarDuvidas}
              </a>
            </Button>
          </>
        }
      />

      <AbasSindicato atual={LINKS.beneficios.href} />

      {/* Serviços do sindicato (E66): sem nenhum no site, a seção some. */}
      {servicos.length > 0 ? (
        <section aria-labelledby="servicos" className="conteudo-site flex flex-col gap-8 py-14 lg:gap-10 lg:py-20">
          <CabecalhoDeSecao id="servicos" eyebrow={t.servicos.eyebrow} titulo={t.servicos.titulo} texto={t.servicos.texto} />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6" data-testid="servicos-do-site">
            {servicos.map((s) => (
              <CartaoServico key={s.id} servico={s} />
            ))}
          </ul>
        </section>
      ) : null}

      {/* Parceiros */}
      <section aria-labelledby="parceiros" className="bg-fundo-superficie-alt">
        <div className="conteudo-site flex flex-col gap-8 py-14 lg:gap-10 lg:py-20">
          <CabecalhoDeSecao id="parceiros" eyebrow={t.parceiros.eyebrow} titulo={t.parceiros.titulo} texto={t.parceiros.texto} />
          {parceiros.total > 0 ? (
            <SeletorDeFiltro
              acao={LINKS.beneficios.href}
              id="categoria-beneficios"
              nome="categoria"
              rotulo={t.parceiros.categoriaRotulo}
              rotuloDeTodas={t.parceiros.todasAsCategorias}
              opcoes={parceiros.categorias.map((c) => ({ valor: c.slug, nome: c.nome, total: c.total }))}
              atual={categoria}
              total={parceiros.total}
              rotuloDoFormulario="Filtrar os parceiros"
            />
          ) : null}
          {parceiros.itens.length > 0 ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6 2xl:grid-cols-4" data-testid="parceiros-do-site">
              {parceiros.itens.map((p) => (
                <CartaoParceiro key={p.id} parceiro={p} />
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-[20px] border border-dashed border-borda-padrao bg-fundo-superficie px-6 py-12 text-center">
              <span className="flex size-14 items-center justify-center rounded-full bg-destaque-azul-suave text-destaque-azul">
                <Gift aria-hidden className="size-6" />
              </span>
              <p className="texto-titulo-card text-texto-primario">{categoria ? t.parceiros.semParceirosNaCategoria : t.parceiros.semParceirosTitulo}</p>
              {categoria ? (
                <Button asChild variant="secundario" size="pequeno" className="botao-que-levanta">
                  <Link href={`${LINKS.beneficios.href}#parceiros`} scroll={false}>
                    {t.parceiros.verTodas}
                  </Link>
                </Button>
              ) : (
                <p className="texto-pequeno text-texto-secundario">{t.parceiros.semParceirosTexto}</p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Passo a passo */}
      <section aria-labelledby="passos" className="bg-fundo-marinho text-texto-invertido">
        <div className="conteudo-site flex flex-col gap-8 py-14 lg:gap-10 lg:py-20">
          <div className="flex flex-col gap-3">
            <Eyebrow sobreEscuro>{t.passos.eyebrow}</Eyebrow>
            <h2 id="passos" className="texto-titulo-secao-mobile lg:texto-titulo-secao">
              {t.passos.titulo}
            </h2>
          </div>
          <ol className="grid gap-4 md:grid-cols-3 lg:gap-6">
            {t.passos.itens.map((passo, i) => (
              <li key={passo.titulo} className="flex flex-col gap-3 rounded-[20px] border border-sobre-escuro-borda bg-sobre-escuro-superficie p-6 lg:p-8">
                <span aria-hidden className="font-condensed text-[48px] leading-none font-extrabold text-destaque-amarelo lg:text-[56px]">
                  {dois(i + 1)}
                </span>
                <h3 className="texto-titulo-card-grande">{passo.titulo}</h3>
                <p className="texto-pequeno text-texto-invertido-sec">
                  <TextoDoSite texto={passo.texto} />
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Dúvidas frequentes */}
      <section aria-labelledby="duvidas" className="conteudo-site grid gap-8 py-14 lg:grid-cols-[minmax(0,400px)_1fr] lg:gap-16 lg:py-20">
        <div className="flex flex-col gap-4">
          <Eyebrow>{t.duvidas.eyebrow}</Eyebrow>
          <h2 id="duvidas" tabIndex={-1} className="texto-titulo-secao-mobile scroll-mt-28 text-texto-primario outline-none lg:texto-titulo-secao">
            {t.duvidas.titulo}
          </h2>
          <p className="texto-corpo text-texto-secundario">
            {t.duvidas.texto} Atendimento: <TextoDoSite texto={config.contato.horario} />
          </p>
          <Button asChild className="botao-que-levanta self-start">
            <a href={whatsapp} target="_blank" rel="noopener noreferrer">
              <IconeFigma src="/site/icone-whatsapp.svg" tamanho={18} />
              {t.duvidas.acao}
              <span className="sr-only">(abre em nova aba)</span>
            </a>
          </Button>
        </div>
        <Duvidas perguntas={t.duvidas.perguntas} />
      </section>

      <FilieSe linkFiliacao={linkFiliacao(config)} naPaginaDosBeneficios />
    </>
  );
}
