"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { PERSONALIZADO_MAXIMO_DIAS, type Periodo } from "@/lib/agenda/relatorio/periodo";
import { ANO_MINIMO, NOMES_DOS_MESES, somarDias } from "@/lib/datas";
import { cn } from "@/lib/utils";

import { CLASSE_DO_CAMPO_DE_DATA, EscolhaDoDia } from "./escolha-do-dia";

const comDoisDigitos = (n: number) => String(n).padStart(2, "0");

/** O mês inteiro ("2026-12-01" a "2026-12-31"). */
function periodoDoMes(ano: number, mes: number): Periodo {
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return { tipo: "mes", de: `${ano}-${comDoisDigitos(mes)}-01`, ate: `${ano}-${comDoisDigitos(mes)}-${comDoisDigitos(ultimo)}` };
}

/**
 * Escolha do período em campos, no lugar do título com setas (E69): Dia no calendário do aparelho; Mês em dois
 * seletores, mês e ano (o `<input type="month">` não funciona no Firefox nem no Safari do computador); Ano num
 * seletor, de 2000 até o ano atual; Personalizado com “De” e “Até” e o botão “Ver período”, até 366 dias.
 * O tipo (Dia, Mês, Ano, Personalizado) fica fora, com quem usa. `idBase` dá os ids dos campos: o primeiro é
 * `${idBase}-campo`, para quem quiser pôr o foco nele.
 */
export function EscolhaDoPeriodo({
  idBase,
  periodo,
  hoje,
  aoEscolher,
}: {
  idBase: string;
  periodo: Periodo;
  hoje: string;
  aoEscolher: (periodo: Periodo) => void;
}) {
  const [ano, mes] = periodo.de.split("-").map(Number) as [number, number];
  const anoAtual = Number(hoje.slice(0, 4));
  // Do ano atual para trás; um ano futuro vindo do endereço também aparece, para o seletor mostrar o que está na tela.
  const anos = Array.from({ length: Math.max(anoAtual, ano) - ANO_MINIMO + 1 }, (_, i) => Math.max(anoAtual, ano) - i);
  const campo = `${idBase}-campo`;

  switch (periodo.tipo) {
    case "dia":
      return <EscolhaDoDia id={campo} rotulo="Dia" valor={periodo.de} aoEscolher={(dia) => aoEscolher({ tipo: "dia", de: dia, ate: dia })} />;
    case "mes":
      return (
        <span className="flex gap-2">
          <Seletor id={campo} rotulo="Mês" valor={mes} aoMudar={(m) => aoEscolher(periodoDoMes(ano, m))} className="w-36">
            {NOMES_DOS_MESES.map((nome, i) => (
              <option key={nome} value={i + 1}>
                {nome}
              </option>
            ))}
          </Seletor>
          <Seletor id={`${idBase}-ano`} rotulo="Ano" valor={ano} aoMudar={(a) => aoEscolher(periodoDoMes(a, mes))} className="w-28">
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
        <Seletor id={campo} rotulo="Ano" valor={ano} aoMudar={(a) => aoEscolher({ tipo: "ano", de: `${a}-01-01`, ate: `${a}-12-31` })} className="w-28">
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

function Seletor({
  id,
  rotulo,
  valor,
  aoMudar,
  className,
  children,
}: {
  id: string;
  rotulo: string;
  valor: number;
  aoMudar: (valor: number) => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span>
      <label htmlFor={id} className="sr-only">
        {rotulo}
      </label>
      <select id={id} value={valor} onChange={(e) => aoMudar(Number(e.target.value))} className={cn(CLASSE_DO_CAMPO_DE_DATA, className)}>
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
      <EscolhaDoDia id={`${idBase}-campo`} rotulo="De" rotuloVisivel valor={de} aoEscolher={setDe} />
      <EscolhaDoDia id={`${idBase}-ate`} rotulo="Até" rotuloVisivel valor={ate} min={de} max={ateMaximo} aoEscolher={setAte} />
      <Button type="submit" variant="secundario" className="rounded-full">
        Ver período
      </Button>
      <p className="texto-pequeno text-texto-terciario sm:self-center">Até {PERSONALIZADO_MAXIMO_DIAS} dias por vez.</p>
    </form>
  );
}
