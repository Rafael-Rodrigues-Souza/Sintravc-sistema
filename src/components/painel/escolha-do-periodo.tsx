"use client";

import Link from "next/link";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { useSeletorNoEndereco } from "@/components/use-seletor";
import { periodoDoTipo } from "@/lib/agenda/relatorio/periodo";
import { ANO_MINIMO, NOMES_DOS_MESES, somarDias } from "@/lib/datas";
import { doAno, doDia, doMes, PERSONALIZADO_MAXIMO_DIAS, TIPOS_DE_PERIODO, type Periodo, type TipoDePeriodo } from "@/lib/periodo";
import { cn } from "@/lib/utils";

import { CLASSE_DO_CAMPO_DE_DATA, EscolhaDoDia } from "./escolha-do-dia";

const NOME_DO_TIPO: Record<TipoDePeriodo, string> = { dia: "Dia", mes: "Mês", ano: "Ano", personalizado: "Personalizado" };

/**
 * As abas do tipo de período (Dia, Mês, Ano, Personalizado), como links: a troca vai para o endereço. Ao trocar,
 * parte de `referencia` (hoje, se estiver no período; senão, o começo dele). Relatórios (E69) e Atividade (E73).
 */
export function AbasDoPeriodo({ periodo, referencia, endereco }: { periodo: Periodo; referencia: string; endereco: (periodo: Periodo) => string }) {
  return (
    <nav aria-label="Tipo de período" className="flex shrink-0 rounded-full border border-borda-padrao bg-fundo-superficie p-1">
      {TIPOS_DE_PERIODO.map((tipo) => (
        <Link
          key={tipo}
          href={endereco(periodoDoTipo(tipo, referencia, periodo))}
          scroll={false}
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
  );
}

/** O id do primeiro campo da escolha, para quem quiser pôr o foco nele (o “Alterar” do Exportar). */
export const campoDoPeriodo = (idBase: string) => `${idBase}-campo`;

/**
 * Escolha do período em campos, no lugar do título com setas (E69): Dia no calendário do aparelho; Mês em dois
 * seletores, mês e ano (o `<input type="month">` não funciona no Firefox nem no Safari do computador); Ano num
 * seletor, de 2000 até o ano atual; Personalizado com “De” e “Até” e o botão “Ver período”, até 366 dias.
 * O tipo (Dia, Mês, Ano, Personalizado) fica fora, com quem usa. `idBase` dá os ids dos campos: o primeiro é
 * `campoDoPeriodo(idBase)`. As datas avisam em `aoEscolher`; os seletores vão sozinhos para o endereço de
 * `enderecoCom`, que troca o período do endereço recebido (E97).
 */
export function EscolhaDoPeriodo({
  idBase,
  periodo,
  hoje,
  aoEscolher,
  enderecoCom,
}: {
  idBase: string;
  periodo: Periodo;
  hoje: string;
  aoEscolher: (periodo: Periodo) => void;
  enderecoCom: (mudar: (atual: Periodo) => Periodo, base: URL) => string;
}) {
  const [ano, mes] = anoEMes(periodo);
  const anoAtual = Number(hoje.slice(0, 4));
  // Do ano atual para trás; um ano futuro vindo do endereço também aparece, para o seletor mostrar o que está na tela.
  const anos = Array.from({ length: Math.max(anoAtual, ano) - ANO_MINIMO + 1 }, (_, i) => Math.max(anoAtual, ano) - i);
  const campo = campoDoPeriodo(idBase);

  switch (periodo.tipo) {
    case "dia":
      return <EscolhaDoDia id={campo} rotulo="Dia" valor={periodo.de} aoEscolher={(dia) => aoEscolher(doDia(dia))} />;
    case "mes":
      return (
        <span className="flex gap-2">
          <Seletor id={campo} rotulo="Mês" valor={mes} destino={(m, base) => enderecoCom((atual) => doMes(anoEMes(atual)[0], m), base)} className="w-36">
            {NOMES_DOS_MESES.map((nome, i) => (
              <option key={nome} value={i + 1}>
                {nome}
              </option>
            ))}
          </Seletor>
          <Seletor id={`${idBase}-ano`} rotulo="Ano" valor={ano} destino={(a, base) => enderecoCom((atual) => doMes(a, anoEMes(atual)[1]), base)} className="w-28">
            {anos.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Seletor>
        </span>
      );
    case "ano":
      return (
        <Seletor id={campo} rotulo="Ano" valor={ano} destino={(a, base) => enderecoCom(() => doAno(a), base)} className="w-28">
          {anos.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </Seletor>
      );
    case "personalizado":
      return <Personalizado key={`${periodo.de}-${periodo.ate}`} idBase={idBase} periodo={periodo} aoEscolher={aoEscolher} />;
  }
}

const anoEMes = (periodo: Periodo) => periodo.de.split("-").map(Number) as [number, number];

function Seletor({
  id,
  rotulo,
  valor,
  destino,
  className,
  children,
}: {
  id: string;
  rotulo: string;
  valor: number;
  destino: (valor: number, base: URL) => string;
  className?: string;
  children: React.ReactNode;
}) {
  const { campo } = useSeletorNoEndereco(String(valor), (novo, base) => destino(Number(novo), base));
  return (
    <span>
      <label htmlFor={id} className="sr-only">
        {rotulo}
      </label>
      <select id={id} {...campo} className={cn(CLASSE_DO_CAMPO_DE_DATA, className)}>
        {children}
      </select>
    </span>
  );
}

/** “De” e “Até” só valem juntos: o período muda no “Ver período” (ou no Enter), não a cada campo. */
function Personalizado({ idBase, periodo, aoEscolher }: { idBase: string; periodo: Periodo; aoEscolher: (periodo: Periodo) => void }) {
  const [de, setDe] = React.useState(periodo.de);
  const [ate, setAte] = React.useState(periodo.ate);
  const ateMaximo = somarDias(de, PERSONALIZADO_MAXIMO_DIAS - 1);
  return (
    <form
      className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        if (de && ate) aoEscolher({ tipo: "personalizado", de, ate });
      }}
    >
      <EscolhaDoDia id={campoDoPeriodo(idBase)} rotulo="De" rotuloVisivel valor={de} aoEscolher={setDe} />
      <EscolhaDoDia id={`${idBase}-ate`} rotulo="Até" rotuloVisivel valor={ate} min={de} max={ateMaximo} aoEscolher={setAte} />
      <Button type="submit" variant="secundario" className="rounded-full">
        Ver período
      </Button>
      <p className="texto-pequeno text-texto-terciario sm:self-center">Até {PERSONALIZADO_MAXIMO_DIAS} dias por vez.</p>
    </form>
  );
}
