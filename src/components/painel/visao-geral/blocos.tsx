import {
  CalendarDays,
  ChevronRight,
  CircleCheck,
  Eye,
  EyeOff,
  FileText,
  FolderClosed,
  Handshake,
  ImageIcon,
  Megaphone,
  PenLine,
  Scale,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";

import { EncerrarComunicado } from "@/app/painel/(painel)/comunicados/encerrar-comunicado";
import { SeloEstado } from "@/app/painel/(painel)/conteudos/selos";
import { DOCUMENTOS, ITENS } from "@/components/painel/itens-criar";
import { Button } from "@/components/ui/button";
import type { ComunicadoDaFaixa } from "@/lib/comunicados/faixa";
import { editorDo } from "@/lib/conteudos/editor";
import { rotuloDoConteudo, type TipoDeConteudo } from "@/lib/conteudos/tipo-do-conteudo";
import { dataNaBahia, horaNaBahia } from "@/lib/datas";
import type { Contadores, ConteudoResumido } from "@/lib/visao-geral/resumo";
import type { Tarefa } from "@/lib/visao-geral/tarefas";
import { diaEMes, diaRelativo, quandoCurto, quandoRelativo } from "@/lib/visao-geral/textos";
import { cn } from "@/lib/utils";

const CARTAO = "rounded-[20px] border border-borda-padrao bg-fundo-superficie";

const NOME_DO_TIPO: Record<TipoDeConteudo, { rotulo: string; icone: typeof FileText }> = {
  noticia: { rotulo: "Notícia", icone: FileText },
  edital: { rotulo: "Edital", icone: FolderClosed },
  acordo: { rotulo: "Acordo", icone: Scale },
};

// --- Comunicado no ar ------------------------------------------------------------------------

export function ComunicadoNoAr({ comunicados, agora, podeGerenciar }: { comunicados: ComunicadoDaFaixa[]; agora: Date; podeGerenciar: boolean }) {
  const [primeiro] = comunicados;
  if (!primeiro) return null;
  const sai = `${diaRelativo(primeiro.fim, agora) === "Hoje" ? "hoje" : dataNaBahia(primeiro.fim).slice(0, 5)} às ${horaNaBahia(primeiro.fim)}`;
  const ativos = comunicados.length === 1 ? "1 comunicado no ar" : `${comunicados.length} comunicados no ar`;
  return (
    <section aria-labelledby="comunicado-no-ar" className="flex flex-col gap-3 rounded-[20px] bg-status-aviso-fundo p-4 text-status-aviso-texto sm:flex-row sm:items-center sm:gap-4 sm:px-5">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Megaphone aria-hidden className="mt-0.5 size-5 shrink-0" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="comunicado-no-ar" className="texto-titulo-card-pequeno break-words">
            Comunicado no ar: “{primeiro.titulo}”
          </h2>
          <p className="texto-pequeno">
            Sai do ar sozinho {sai} · {ativos}
          </p>
        </div>
      </div>
      {podeGerenciar ? (
        <div className="flex shrink-0 gap-2">
          <Button asChild variant="secundario" size="pequeno" className="max-sm:hidden">
            <Link href={`/painel/comunicados?abrir=${primeiro.id}`}>Editar</Link>
          </Button>
          <EncerrarComunicado id={primeiro.id} titulo={primeiro.titulo} className="max-sm:hidden" />
          {/* No celular, como no frame M 119:3528: só “Gerenciar”. */}
          <Button asChild variant="secundario" size="pequeno" className="sm:hidden">
            <Link href="/painel/comunicados">Gerenciar</Link>
          </Button>
        </div>
      ) : null}
    </section>
  );
}

// --- Contadores ------------------------------------------------------------------------------

export function ContadoresDosEstados({ c, agora }: { c: Contadores; agora: Date }) {
  const proximo = c.proximoAgendado ? `Próximo ${quandoCurto(c.proximoAgendado, agora).replace(" · ", " às ").replace(/^\w/, (l) => l.toLowerCase())}` : "Nenhum agendado";
  const itens = [
    { estado: "publicado", icone: Eye, numero: c.noAr, rotulo: "No ar", apoio: c.publicadosEm7Dias === 1 ? "1 publicado nos últimos 7 dias" : `${c.publicadosEm7Dias} publicados nos últimos 7 dias`, href: "/painel/conteudos?estado=publicado" },
    { estado: "agendado", icone: CalendarDays, numero: c.agendados, rotulo: "Agendados", apoio: proximo, href: "/painel/conteudos?estado=agendado" },
    { estado: "rascunho", icone: PenLine, numero: c.rascunhos, rotulo: "Rascunhos", apoio: `${c.rascunhosParados} ${c.rascunhosParados === 1 ? "parado" : "parados"} há mais de ${c.diasParado} dias`, href: "/painel/conteudos?estado=rascunho" },
    { estado: "oculto", icone: EyeOff, numero: c.ocultos, rotulo: "Ocultos", apoio: "Fora do site, guardados no painel", href: "/painel/conteudos?estado=oculto" },
  ] as const;
  return (
    <ul aria-label="Conteúdos por estado" className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      {itens.map((i) => (
        <li key={i.estado}>
          <Link
            href={i.href}
            className={cn(CARTAO, "flex h-full flex-col gap-3 p-4 outline-none hover:bg-fundo-superficie-alt focus-visible:ring-[3px] focus-visible:ring-ring lg:p-5")}
          >
            <span className="flex items-center justify-between gap-2">
              <span aria-hidden className="flex size-10 items-center justify-center rounded-full bg-fundo-superficie-alt text-texto-secundario max-lg:hidden">
                <i.icone className="size-5" />
              </span>
              <SeloEstado estado={i.estado} className="lg:ml-auto" />
            </span>
            <span className="flex items-baseline gap-2">
              <span className="texto-numero-destaque-mobile text-texto-primario lg:texto-numero-destaque">{i.numero}</span>
              <span className="texto-corpo text-texto-secundario">{i.rotulo}</span>
            </span>
            <span className="texto-pequeno text-texto-secundario max-lg:hidden">{i.apoio}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// --- Precisa de atenção ----------------------------------------------------------------------

const ICONE_DA_TAREFA: Record<Tarefa["tipo"], { icone: typeof FileText; classe: string }> = {
  vigencia: { icone: TriangleAlert, classe: "bg-status-aviso-fundo text-status-aviso-texto" },
  agendado_hoje: { icone: CalendarDays, classe: "bg-destaque-azul-suave text-destaque-azul" },
  rascunhos_parados: { icone: PenLine, classe: "bg-status-neutro-fundo text-status-neutro-texto" },
  imagens_sem_alt: { icone: ImageIcon, classe: "bg-status-perigo-fundo text-status-perigo-texto" },
  parceiro_vencendo: { icone: Handshake, classe: "bg-status-aviso-fundo text-status-aviso-texto" },
};

export function PrecisaDeAtencao({ tarefas }: { tarefas: Tarefa[] }) {
  return (
    <section aria-labelledby="precisa-de-atencao" className={cn(CARTAO, "flex flex-col gap-1 p-4 lg:p-6")}>
      <h2 id="precisa-de-atencao" className="texto-titulo-card text-texto-primario">
        Precisa de atenção
      </h2>
      <p className="texto-pequeno text-texto-secundario max-lg:hidden">Tarefas geradas automaticamente pelo sistema.</p>
      {tarefas.length === 0 ? (
        <div className="mt-3 flex flex-col items-center gap-2 border-t border-borda-padrao px-4 pt-6 pb-3 text-center">
          <span aria-hidden className="flex size-12 items-center justify-center rounded-full bg-status-sucesso-fundo text-status-sucesso-texto">
            <CircleCheck className="size-6" />
          </span>
          <p className="texto-corpo text-texto-primario">Tudo em dia: nada precisa da sua atenção agora.</p>
          <Link href="/painel/conteudos" className="alvo-toque texto-rotulo text-destaque-azul underline-offset-4 hover:underline">
            Ver os conteúdos
          </Link>
        </div>
      ) : (
        <ul className="mt-2 flex flex-col">
          {tarefas.map((t) => {
            const { icone: Icone, classe } = ICONE_DA_TAREFA[t.tipo];
            return (
              <li key={t.chave} className="relative flex items-center gap-3 border-t border-borda-padrao py-3 lg:gap-4 lg:py-4">
                <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", classe)}>
                  <Icone className="size-5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="texto-titulo-card-pequeno break-words text-texto-primario">{t.titulo}</p>
                  <p className="texto-pequeno break-words text-texto-secundario">{t.texto}</p>
                </div>
                {/* Um link só: no celular cobre a linha toda (com a seta); no computador, é o botão. */}
                <Link
                  href={t.link}
                  aria-label={`${t.acao}: ${t.titulo}`}
                  className={cn(
                    "shrink-0 outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                    "max-lg:flex max-lg:size-11 max-lg:items-center max-lg:justify-center max-lg:rounded-full max-lg:text-texto-secundario max-lg:after:absolute max-lg:after:inset-0",
                    "lg:alvo-toque lg:inline-flex lg:h-10 lg:items-center lg:rounded-full lg:border-[1.5px] lg:border-borda-forte lg:px-5 lg:texto-botao lg:text-texto-primario lg:hover:bg-fundo-superficie-alt",
                  )}
                >
                  <span className="max-lg:hidden">{t.acao}</span>
                  <ChevronRight aria-hidden className="size-5 lg:hidden" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// --- Editados recentemente -------------------------------------------------------------------

export function EditadosRecentemente({ itens, agora }: { itens: ConteudoResumido[]; agora: Date }) {
  return (
    <section aria-labelledby="editados-recentemente" className={cn(CARTAO, "flex flex-col gap-3 p-6 max-lg:hidden")}>
      <div className="flex items-center justify-between gap-4">
        <h2 id="editados-recentemente" className="texto-titulo-card text-texto-primario">
          Editados recentemente
        </h2>
        <Link href="/painel/conteudos" className="alvo-toque inline-flex items-center gap-1 texto-rotulo text-destaque-azul underline-offset-4 hover:underline">
          Ver todos os conteúdos
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      </div>
      {itens.length === 0 ? (
        <p className="texto-corpo text-texto-secundario">Nenhum conteúdo ainda. Use “Criar conteúdo” para começar.</p>
      ) : (
        <table className="w-full table-fixed text-left">
          <thead>
            <tr className="texto-etiqueta text-texto-secundario uppercase">
              <th scope="col" className="w-[44%] pb-2 font-[inherit]">Título</th>
              <th scope="col" className="pb-2 font-[inherit]">Tipo</th>
              <th scope="col" className="pb-2 font-[inherit]">Estado</th>
              <th scope="col" className="pb-2 font-[inherit]">Atualizado</th>
            </tr>
          </thead>
          <tbody>
            {itens.map((c) => {
              const { rotulo, icone: Icone } = NOME_DO_TIPO[c.tipo];
              return (
                <tr key={c.id} className="border-t border-borda-padrao">
                  <td className="pr-3">
                    {/* O link ocupa a altura da linha: 44 px de toque (E48). */}
                    <Link href={editorDo(c.tipo, c.id)} className="block truncate py-3 texto-rotulo text-texto-primario underline-offset-4 hover:underline">
                      {rotuloDoConteudo(c.tipo, c.titulo)}
                    </Link>
                  </td>
                  <td className="py-3 pr-3 texto-pequeno text-texto-secundario">
                    <span className="inline-flex items-center gap-1.5">
                      <Icone aria-hidden className="size-4" />
                      {rotulo}
                    </span>
                  </td>
                  <td className="py-3 pr-3">
                    <SeloEstado estado={c.estado} />
                  </td>
                  <td className="py-3 texto-pequeno text-texto-secundario">{quandoRelativo(c.atualizadoEm, agora)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

// --- Criar rapidamente -----------------------------------------------------------------------

export function CriarRapidamente({ podeCriarDocumento }: { podeCriarDocumento: boolean }) {
  const itens = podeCriarDocumento ? [...ITENS, ...DOCUMENTOS] : ITENS;
  return (
    <section aria-labelledby="criar-rapidamente" className={cn(CARTAO, "flex flex-col gap-1 p-6 max-lg:hidden")}>
      <h2 id="criar-rapidamente" className="texto-titulo-card text-texto-primario">
        Criar rapidamente
      </h2>
      <p className="texto-pequeno text-texto-secundario">Escolha o tipo. O formulário se adapta a ele.</p>
      <ul className="mt-2 flex flex-col">
        {itens.map((i) => (
          <li key={i.rotulo}>
            <Link href={i.href} className="flex items-center gap-3 rounded-[14px] px-2 py-3 outline-none hover:bg-fundo-superficie-alt focus-visible:ring-[3px] focus-visible:ring-ring">
              <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-destaque-azul-suave text-destaque-azul">
                <i.icone className="size-5" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="texto-titulo-card-pequeno text-texto-primario">{i.rotulo}</span>
                <span className="texto-pequeno text-texto-secundario">{i.descricao}</span>
              </span>
              <ChevronRight aria-hidden className="size-5 shrink-0 text-texto-secundario" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// --- Próximas publicações --------------------------------------------------------------------

export function ProximasPublicacoes({ itens, agora }: { itens: ConteudoResumido[]; agora: Date }) {
  return (
    <section aria-labelledby="proximas-publicacoes" className={cn(CARTAO, "flex flex-col gap-3 p-4 lg:p-6")}>
      <div className="flex items-center justify-between gap-4">
        <h2 id="proximas-publicacoes" className="texto-titulo-card text-texto-primario">
          Próximas publicações
        </h2>
        <Link href="/painel/conteudos?visao=calendario" className="alvo-toque inline-flex items-center gap-1 texto-rotulo text-destaque-azul underline-offset-4 hover:underline">
          Calendário
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      </div>
      {itens.length === 0 ? (
        <p className="texto-pequeno text-texto-secundario">Nada agendado. Ao agendar uma publicação, ela aparece aqui.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {itens.map((c) => {
            const { dia, mes } = diaEMes(c.agendadoPara!);
            return (
              <li key={c.id}>
                <Link href={editorDo(c.tipo, c.id)} className="flex items-center gap-3 rounded-[14px] p-1.5 outline-none hover:bg-fundo-superficie-alt focus-visible:ring-[3px] focus-visible:ring-ring">
                  <span aria-hidden className="flex size-12 shrink-0 flex-col items-center justify-center rounded-[12px] bg-destaque-azul-suave text-destaque-azul">
                    <span className="texto-titulo-card leading-none">{dia}</span>
                    <span className="texto-etiqueta uppercase">{mes}</span>
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="texto-titulo-card-pequeno break-words text-texto-primario">{rotuloDoConteudo(c.tipo, c.titulo)}</span>
                    <span className="texto-pequeno text-texto-secundario">{quandoCurto(c.agendadoPara!, agora)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
