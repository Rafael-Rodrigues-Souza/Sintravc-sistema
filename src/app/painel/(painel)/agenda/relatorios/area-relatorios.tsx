"use client";

import { CalendarDays, ChevronLeft, ChevronRight, Info } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";

import { IconeDoServico } from "@/components/icone-do-servico";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import type { TelaDoRelatorio } from "@/lib/agenda/relatorio/dados";
import { enderecoDoRelatorio } from "@/lib/agenda/relatorio/endereco";
import { periodoDoTipo, periodoEmNumeros, periodoVizinho, TIPOS_DE_PERIODO, type Periodo, type TipoDePeriodo } from "@/lib/agenda/relatorio/periodo";
import {
  comparecimento,
  ESCOLHA_MEUS,
  ESCOLHA_TODOS,
  LISTAS,
  NOME_DA_LISTA,
  numeroEmTexto,
  porcentagem,
  textoDaComparacao,
  type ListaDoRelatorio,
  type NumerosDoServico,
} from "@/lib/agenda/relatorio/tipos";
import { bahiaEmCampos } from "@/lib/datas";
import { cn } from "@/lib/utils";

import { SeloDoEstado } from "../selo-do-estado";
import { GraficoRealizados } from "./grafico-realizados";

const NOME_DO_TIPO: Record<TipoDePeriodo, string> = { dia: "Dia", mes: "Mês", ano: "Ano", personalizado: "Personalizado" };

const SETAS: Record<TipoDePeriodo, [string, string]> = {
  dia: ["Dia anterior", "Próximo dia"],
  mes: ["Mês anterior", "Próximo mês"],
  ano: ["Ano anterior", "Próximo ano"],
  personalizado: ["Período anterior", "Próximo período"],
};

const CLASSE_DO_SELETOR =
  "alvo-toque h-11 w-full min-w-0 rounded-full border border-borda-padrao bg-fundo-superficie px-4 texto-pequeno text-texto-primario outline-none focus-visible:ring-[3px] focus-visible:ring-ring sm:w-64";
const CLASSE_DA_SETA =
  "alvo-toque flex size-11 shrink-0 items-center justify-center rounded-full border border-borda-padrao bg-fundo-superficie text-texto-primario outline-none hover:bg-fundo-superficie-alt focus-visible:ring-[3px] focus-visible:ring-ring";
const CLASSE_DO_CARTAO = "rounded-[20px] border border-borda-padrao bg-fundo-superficie";

/**
 * Relatórios de atendimento (E69; Figma 216:34990, 218:35163 e o mobile 245:37279). Tudo vem do endereço:
 * período, serviço, lista e página. No celular e no tablet em pé (abaixo de lg): números 2×2, Por serviço em
 * lista, Exportar e a lista em cartões, sem gráfico; do tablet deitado em diante, gráfico e tabelas.
 */
export function AreaRelatorios({ tela, ehAtendimento, exportar }: { tela: TelaDoRelatorio; ehAtendimento: boolean; exportar?: React.ReactNode }) {
  const { periodo, escolha, lista } = tela;
  const servicoNaUrl = escolha === (ehAtendimento ? ESCOLHA_MEUS : ESCOLHA_TODOS) ? undefined : escolha;
  const endereco = (mudanca: { periodo?: Periodo; servico?: string; lista?: ListaDoRelatorio; pagina?: number }) =>
    enderecoDoRelatorio({
      periodo: mudanca.periodo ?? periodo,
      servico: "servico" in mudanca ? mudanca.servico : servicoNaUrl,
      lista: "lista" in mudanca ? mudanca.lista : lista.tipo,
      pagina: mudanca.pagina,
    });

  const semServicos = tela.servicos.length === 0;

  return (
    <div className="flex flex-col gap-5">
      <BarraDoPeriodo tela={tela} ehAtendimento={ehAtendimento} endereco={endereco} exportar={exportar} />

      {semServicos ? (
        <Vazio frase="Você ainda não é responsável por nenhum serviço, então não há relatório para mostrar. Quem define os responsáveis é o Administrador geral.">
          <Button asChild variant="secundario">
            <Link href="/painel/agenda">Ver a agenda</Link>
          </Button>
        </Vazio>
      ) : (
        <>
          <LinhaDeInformacao tela={tela} ehAtendimento={ehAtendimento} />
          <FaixaDeEspera tela={tela} />
          <Numeros tela={tela} />
          {tela.grafico.agrupamento ? (
            <GraficoRealizados barras={tela.grafico.barras} agrupamento={tela.grafico.agrupamento} hoje={tela.hoje} emAndamento={tela.emAndamento} />
          ) : null}
          <PorServico tela={tela} />
          {exportar ? <div className="lg:hidden">{exportar}</div> : null}
          <ListaDeAtendimentos tela={tela} endereco={endereco} />
        </>
      )}
    </div>
  );
}

function BarraDoPeriodo({
  tela,
  ehAtendimento,
  endereco,
  exportar,
}: {
  tela: TelaDoRelatorio;
  ehAtendimento: boolean;
  endereco: (m: { periodo?: Periodo; servico?: string; lista?: ListaDoRelatorio; pagina?: number }) => string;
  exportar?: React.ReactNode;
}) {
  const router = useRouter();
  const { periodo } = tela;
  // Ao trocar o tipo, parte de hoje se ele estiver no período; senão, do começo do período.
  const referencia = tela.emAndamento ? tela.hoje : periodo.de;
  const anterior = periodoVizinho(periodo, -1);
  const proximo = periodoVizinho(periodo, 1);
  const [rotuloAnterior, rotuloProximo] = SETAS[periodo.tipo];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
        <nav aria-label="Tipo de período" className="flex shrink-0 rounded-full border border-borda-padrao bg-fundo-superficie p-1">
          {TIPOS_DE_PERIODO.map((tipo) => (
            <Link
              key={tipo}
              href={endereco({ periodo: periodoDoTipo(tipo, referencia, periodo), pagina: 1 })}
              aria-current={periodo.tipo === tipo ? "page" : undefined}
              className={cn(
                "alvo-toque flex h-9 flex-1 items-center justify-center rounded-full px-3 texto-pequeno font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring sm:px-5 lg:flex-none",
                periodo.tipo === tipo ? "bg-destaque-marinho-fixo text-texto-invertido" : "text-texto-secundario hover:text-texto-primario",
              )}
            >
              {NOME_DO_TIPO[tipo]}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Link href={endereco({ periodo: anterior, pagina: 1 })} aria-label={rotuloAnterior} className={CLASSE_DA_SETA}>
            <ChevronLeft aria-hidden className="size-5" />
          </Link>
          <h2 id="periodo-titulo" tabIndex={-1} className="min-w-0 flex-1 text-center texto-titulo-card text-texto-primario outline-none lg:flex-none lg:px-2" aria-live="polite">
            {tela.rotulo}
          </h2>
          <Link href={endereco({ periodo: proximo, pagina: 1 })} aria-label={rotuloProximo} className={CLASSE_DA_SETA}>
            <ChevronRight aria-hidden className="size-5" />
          </Link>
        </div>

        {tela.servicos.length > 0 || tela.opcoes.length > 0 ? (
          <div className="flex min-w-0 items-center gap-2">
            <label htmlFor="relatorio-servico" className="shrink-0 texto-pequeno text-texto-secundario">
              Serviço
            </label>
            <select
              id="relatorio-servico"
              value={tela.escolha}
              onChange={(e) => {
                const valor = e.target.value;
                const padrao = ehAtendimento ? ESCOLHA_MEUS : ESCOLHA_TODOS;
                router.push(endereco({ servico: valor === padrao ? undefined : valor, pagina: 1 }), { scroll: false });
              }}
              className={CLASSE_DO_SELETOR}
            >
              {ehAtendimento ? <option value={ESCOLHA_MEUS}>Meus serviços</option> : <option value={ESCOLHA_TODOS}>Todos os serviços</option>}
              {tela.opcoes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {exportar ? <div className="hidden lg:ml-auto lg:block">{exportar}</div> : null}
      </div>

      {periodo.tipo === "personalizado" ? <FormularioPersonalizado key={`${periodo.de}-${periodo.ate}`} periodo={periodo} aoVer={(p) => router.push(endereco({ periodo: p, pagina: 1 }), { scroll: false })} /> : null}
    </div>
  );
}

function FormularioPersonalizado({ periodo, aoVer }: { periodo: Periodo; aoVer: (p: Periodo) => void }) {
  const [de, setDe] = React.useState(periodo.de);
  const [ate, setAte] = React.useState(periodo.ate);
  return (
    <form
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        if (de && ate) aoVer({ tipo: "personalizado", de, ate });
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="texto-pequeno font-semibold text-texto-primario">De</span>
        <input type="date" required value={de} onChange={(e) => setDe(e.target.value)} className={cn(CLASSE_DO_SELETOR, "sm:w-48")} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="texto-pequeno font-semibold text-texto-primario">Até</span>
        <input type="date" required value={ate} min={de} onChange={(e) => setAte(e.target.value)} className={cn(CLASSE_DO_SELETOR, "sm:w-48")} />
      </label>
      <Button type="submit" variant="secundario" className="rounded-full">
        Ver período
      </Button>
      <p className="texto-pequeno text-texto-terciario sm:self-center">Até um ano por vez.</p>
    </form>
  );
}

function LinhaDeInformacao({ tela, ehAtendimento }: { tela: TelaDoRelatorio; ehAtendimento: boolean }) {
  const ate = tela.emAndamento ? tela.hoje : tela.periodo.ate;
  const partes = [
    ehAtendimento && tela.escolha === ESCOLHA_MEUS ? `Você vê só os seus serviços (${listaDeNomes(tela.meus)})` : null,
    periodoEmNumeros(tela.periodo.de, ate),
    tela.emAndamento && tela.periodo.tipo !== "dia" ? `o período fecha em ${tela.periodo.ate.slice(8, 10)}/${tela.periodo.ate.slice(5, 7)}` : null,
  ].filter(Boolean);
  return (
    <p className="flex items-start gap-2 texto-pequeno text-texto-secundario">
      <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>
        {partes.join(" · ")}. Conta como realizado só o atendimento com presença registrada (Concluído).
      </span>
    </p>
  );
}

const listaDeNomes = (nomes: string[]) => (nomes.length <= 1 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`);

/** Os atendimentos que ainda esperam a presença ficam fora dos totais (RN30, RN38). */
function FaixaDeEspera({ tela }: { tela: TelaDoRelatorio }) {
  const { pendentes, terminados } = tela.aguardando;
  const total = pendentes + terminados;
  if (total === 0) return null;
  return (
    <Alerta tipo="aviso" titulo={total === 1 ? "1 atendimento aguarda o registro de presença" : `${total} atendimentos aguardam o registro de presença`}>
      <span className="flex flex-col items-start gap-2">
        <span>Eles só entram nos totais depois que a presença é registrada (Concluído ou Faltou). Atendimentos com exceção ao limite aparecem marcados na lista.</span>
        <Button asChild variant="secundario" size="pequeno">
          <Link href={pendentes > 0 ? "/painel/agenda?pendentes=1" : "/painel/agenda"}>{pendentes > 0 ? "Ver pendentes" : "Abrir a agenda de hoje"}</Link>
        </Button>
      </span>
    </Alerta>
  );
}

function Numeros({ tela }: { tela: TelaDoRelatorio }) {
  const { total } = tela;
  const fracaoDeFaltas = total.realizados + total.faltas === 0 ? null : total.faltas / (total.realizados + total.faltas);
  const cartoes = [
    {
      rotulo: "Atendimentos realizados",
      valor: total.realizados,
      apoio: tela.comparacao ? textoDaComparacao(total.realizados, tela.comparacao) : null,
      tom: tela.comparacao && total.realizados > tela.comparacao.realizados && tela.comparacao.realizados > 0 ? "sucesso" : "neutro",
    },
    { rotulo: "Pessoas atendidas", valor: total.pessoas, apoio: "Pessoas diferentes no período", tom: "neutro" },
    { rotulo: "Faltas", valor: total.faltas, apoio: fracaoDeFaltas === null ? null : `${porcentagem(fracaoDeFaltas)} das presenças registradas`, tom: total.faltas > 0 ? "aviso" : "neutro" },
    {
      rotulo: "Cancelados",
      valor: total.cancelados,
      apoio: total.cancelados > 0 ? `${numeroEmTexto(total.canceladosEquipe)} pela equipe · ${numeroEmTexto(total.canceladosBloqueio)} por bloqueio` : null,
      tom: "neutro",
    },
  ] as const;
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      {cartoes.map((c) => (
        <div key={c.rotulo} className={cn(CLASSE_DO_CARTAO, "flex min-w-0 flex-col gap-1 p-4 lg:p-5")}>
          <dt className="order-2 texto-pequeno text-texto-secundario lg:order-1">{c.rotulo}</dt>
          <dd className="order-1 texto-numero-destaque-mobile text-texto-primario tabular-nums lg:order-2 lg:texto-numero-destaque">{numeroEmTexto(c.valor)}</dd>
          {c.apoio ? (
            <dd
              className={cn(
                "order-3 texto-pequeno",
                c.tom === "sucesso" ? "text-status-sucesso-texto" : c.tom === "aviso" ? "text-status-aviso-texto" : "text-texto-terciario",
              )}
            >
              {c.apoio}
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

const traco = (n: number, mostrar: boolean) => (mostrar ? numeroEmTexto(n) : "—");

function PorServico({ tela }: { tela: TelaDoRelatorio }) {
  const temNumeros = (n: NumerosDoServico) => n.realizados + n.faltas + n.cancelados > 0;
  return (
    <section aria-labelledby="por-servico" className={cn(CLASSE_DO_CARTAO, "overflow-hidden")}>
      <h3 id="por-servico" className="px-4 pt-4 texto-titulo-card text-texto-primario lg:px-6 lg:pt-6">
        Por serviço
      </h3>

      {/* Celular e tablet em pé (Figma M 245:37279): uma linha por serviço. */}
      <ul className="flex flex-col divide-y divide-borda-padrao px-4 pb-2 lg:hidden">
        {tela.porServico.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-3">
            <span className="flex min-w-0 flex-col">
              <span className="texto-corpo font-semibold break-words text-texto-primario">
                {s.nome}
                {s.indisponivel ? <SeloIndisponivel /> : null}
              </span>
              <span className="texto-pequeno text-texto-secundario">
                {comparecimento(s) === null ? "Sem presença registrada" : `${porcentagem(comparecimento(s))} de comparecimento`}
              </span>
            </span>
            <span className="shrink-0 texto-corpo font-semibold text-texto-primario tabular-nums">
              {numeroEmTexto(s.realizados)} {s.realizados === 1 ? "realizado" : "realizados"}
            </span>
          </li>
        ))}
      </ul>

      <table className="mt-4 hidden w-full lg:table">
        <caption className="sr-only">Atendimentos por serviço</caption>
        <thead className="bg-fundo-superficie-alt">
          <tr className="texto-etiqueta text-texto-terciario uppercase">
            <th scope="col" className="px-6 py-3 text-left font-semibold">
              Serviço
            </th>
            {["Realizados", "Faltas", "Cancelados", "Comparecimento", "Pessoas"].map((t) => (
              <th key={t} scope="col" className="px-3 py-3 text-right font-semibold last:pr-6">
                {t}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tela.porServico.map((s) => {
            const mostrar = temNumeros(s) || !s.indisponivel;
            return (
              <tr key={s.id} className={cn("border-t border-borda-padrao texto-pequeno text-texto-primario tabular-nums", !mostrar && "text-texto-terciario")}>
                <th scope="row" className="px-6 py-3.5 text-left font-semibold">
                  <span className="flex items-center gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-destaque-azul-suave text-destaque-azul">
                      <IconeDoServico nome={s.icone} className="size-4" />
                    </span>
                    <span className="break-words">{s.nome}</span>
                    {s.indisponivel ? <SeloIndisponivel /> : null}
                  </span>
                </th>
                <td className="px-3 py-3.5 text-right">{traco(s.realizados, mostrar)}</td>
                <td className="px-3 py-3.5 text-right">{traco(s.faltas, mostrar)}</td>
                <td className="px-3 py-3.5 text-right">{traco(s.cancelados, mostrar)}</td>
                <td className="px-3 py-3.5 text-right">{mostrar ? porcentagem(comparecimento(s)) : "—"}</td>
                <td className="px-3 py-3.5 pr-6 text-right">{traco(s.pessoas, mostrar)}</td>
              </tr>
            );
          })}
        </tbody>
        {tela.porServico.length > 1 ? (
          <tfoot>
            <tr className="border-t border-borda-padrao bg-fundo-superficie-alt texto-pequeno font-bold text-texto-primario tabular-nums">
              <th scope="row" className="px-6 py-3.5 text-left">
                Total
              </th>
              <td className="px-3 py-3.5 text-right">{numeroEmTexto(tela.total.realizados)}</td>
              <td className="px-3 py-3.5 text-right">{numeroEmTexto(tela.total.faltas)}</td>
              <td className="px-3 py-3.5 text-right">{numeroEmTexto(tela.total.cancelados)}</td>
              <td className="px-3 py-3.5 text-right">{porcentagem(comparecimento(tela.total))}</td>
              <td className="px-3 py-3.5 pr-6 text-right">{numeroEmTexto(tela.total.pessoas)}</td>
            </tr>
          </tfoot>
        ) : null}
      </table>
      <p className="border-t border-borda-padrao px-4 py-3 texto-pequeno text-texto-terciario lg:px-6">
        Comparecimento = realizados ÷ (realizados + faltas). Uma pessoa pode usar mais de um serviço, por isso o total de pessoas pode ser menor que a soma.
      </p>
    </section>
  );
}

function SeloIndisponivel() {
  return <span className="ml-2 inline-flex rounded-full bg-status-neutro-fundo px-2 py-0.5 align-middle texto-etiqueta text-status-neutro-texto uppercase">Indisponível</span>;
}

function ListaDeAtendimentos({
  tela,
  endereco,
}: {
  tela: TelaDoRelatorio;
  endereco: (m: { lista?: ListaDoRelatorio; pagina?: number }) => string;
}) {
  const { lista } = tela;
  const contagem: Record<ListaDoRelatorio, number> = { realizados: tela.total.realizados, faltas: tela.total.faltas, cancelados: tela.total.cancelados };
  const comAno = tela.periodo.de.slice(0, 4) !== tela.periodo.ate.slice(0, 4);
  const quando = (inicio: string) => {
    const { data, hora } = bahiaEmCampos(new Date(inicio));
    return `${data.slice(8, 10)}/${data.slice(5, 7)}${comAno ? `/${data.slice(0, 4)}` : ""} · ${hora}`;
  };
  const colunaQuem = lista.tipo === "cancelados" ? "Cancelado por" : "Registrado por";
  const vazio = { realizados: "Nenhum atendimento realizado neste período.", faltas: "Nenhuma falta neste período.", cancelados: "Nenhum cancelamento neste período." }[lista.tipo];

  return (
    <section aria-labelledby="lista-titulo" className={cn(CLASSE_DO_CARTAO, "overflow-hidden")}>
      <div className="flex flex-col gap-3 p-4 lg:p-6 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex flex-col gap-1">
          <h3 id="lista-titulo" className="texto-titulo-card text-texto-primario">
            Lista de atendimentos
          </h3>
          <p className="texto-pequeno text-texto-secundario">Cada atendimento com data, hora, pessoa e quem registrou a presença. É a base da prestação de contas.</p>
        </div>
        <nav aria-label="Qual lista" className="flex flex-wrap gap-2 xl:shrink-0 xl:flex-nowrap">
          {LISTAS.map((tipo) => (
            <Link
              key={tipo}
              href={endereco({ lista: tipo, pagina: 1 })}
              scroll={false}
              aria-current={lista.tipo === tipo ? "page" : undefined}
              className={cn(
                "alvo-toque inline-flex h-10 items-center gap-2 rounded-full border px-4 texto-pequeno font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                lista.tipo === tipo
                  ? "border-destaque-amarelo bg-destaque-amarelo text-destaque-amarelo-texto"
                  : "border-borda-padrao bg-fundo-superficie text-texto-primario hover:bg-fundo-superficie-alt",
              )}
            >
              {NOME_DA_LISTA[tipo]}
              <span className="texto-etiqueta tabular-nums">{numeroEmTexto(contagem[tipo])}</span>
            </Link>
          ))}
        </nav>
      </div>

      {lista.linhas.length === 0 ? (
        <div className="px-4 pb-6 lg:px-6">
          <Vazio frase={vazio}>
            <Button asChild variant="secundario">
              <Link href="/painel/agenda">Ver a agenda</Link>
            </Button>
          </Vazio>
        </div>
      ) : (
        <>
          {/* Celular e tablet em pé: um cartão por atendimento. */}
          <ul className="flex flex-col gap-2 px-4 pb-4 lg:hidden" aria-label={NOME_DA_LISTA[lista.tipo]}>
            {lista.linhas.map((l) => (
              <li key={l.id} data-testid="linha-relatorio" className="flex flex-col gap-1.5 rounded-[14px] border border-borda-padrao p-3">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="texto-pequeno font-semibold text-texto-secundario tabular-nums">{quando(l.inicio)}</span>
                  <span className="flex flex-wrap gap-1.5">
                    {l.excecao ? <SeloExcecao /> : null}
                    <SeloDoEstado estado={l.estado} />
                  </span>
                </span>
                <span className="texto-corpo font-semibold break-words text-texto-primario">{l.pessoa}</span>
                <span className="texto-pequeno break-words text-texto-secundario">
                  {[l.servico, l.titular ? `dependente de ${l.titular}` : null, l.matricula ? `matrícula ${l.matricula}` : null].filter(Boolean).join(" · ")}
                </span>
                {l.registradoPor ? (
                  <span className="texto-pequeno text-texto-terciario">
                    {colunaQuem}: {l.registradoPor}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>

          <table className="hidden w-full lg:table">
            <caption className="sr-only">{NOME_DA_LISTA[lista.tipo]}</caption>
            <thead className="bg-fundo-superficie-alt">
              <tr className="texto-etiqueta text-texto-terciario uppercase">
                {["Data e hora", "Serviço", "Pessoa", "Matrícula", "Situação", colunaQuem].map((t, i) => (
                  <th key={t} scope="col" className={cn("py-3 text-left font-semibold", i === 0 ? "pr-3 pl-6" : i === 5 ? "pr-6 pl-3" : "px-3")}>
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lista.linhas.map((l) => (
                <tr key={l.id} data-testid="linha-relatorio" className="border-t border-borda-padrao texto-pequeno text-texto-primario">
                  <td className="py-3 pr-3 pl-6 whitespace-nowrap tabular-nums">{quando(l.inicio)}</td>
                  <td className="px-3 py-3 break-words">{l.servico}</td>
                  <th scope="row" className="px-3 py-3 text-left font-semibold break-words">
                    {l.pessoa}
                    {l.titular ? <span className="block font-normal text-texto-secundario">dependente de {l.titular}</span> : null}
                  </th>
                  <td className="px-3 py-3 text-texto-secundario tabular-nums">{l.matricula ?? "—"}</td>
                  <td className="px-3 py-3">
                    <span className="flex flex-wrap gap-1.5">
                      <SeloDoEstado estado={l.estado} />
                      {l.excecao ? <SeloExcecao /> : null}
                    </span>
                  </td>
                  <td className="py-3 pr-6 pl-3 break-words text-texto-secundario">{l.registradoPor ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex flex-col gap-3 border-t border-borda-padrao px-4 py-3 sm:flex-row sm:items-center sm:justify-between lg:px-6">
            <p className="texto-pequeno text-texto-terciario" aria-live="polite">
              Mostrando {numeroEmTexto(lista.linhas.length)} de {numeroEmTexto(lista.total)} · mais recentes primeiro
            </p>
            {lista.temMais ? (
              <Button asChild variant="secundario" size="pequeno">
                <Link href={endereco({ pagina: lista.pagina + 1 })} scroll={false}>
                  Ver mais
                </Link>
              </Button>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}

function SeloExcecao() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-destaque-azul-suave px-2.5 py-0.5 texto-pequeno font-semibold whitespace-nowrap text-destaque-azul">
      Exceção ao limite
    </span>
  );
}

function Vazio({ frase, children }: { frase: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[20px] border border-dashed border-borda-padrao px-6 py-10 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-status-neutro-fundo text-texto-secundario">
        <CalendarDays aria-hidden className="size-6" />
      </span>
      <p className="max-w-md texto-corpo text-texto-secundario">{frase}</p>
      {children}
    </div>
  );
}
