"use client";

import { CalendarOff, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogFooter } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { BloqueioDaLista } from "@/lib/agenda/bloqueios";
import { diaCurto } from "@/lib/agenda/regras";

import { acaoRemoverBloqueio } from "../acoes";
import { BloquearHorario } from "./bloquear-horario";

/** "Seg, 07/12" ou "Seg, 07/12 a Qua, 09/12". */
export function periodoEmTexto(b: Pick<BloqueioDaLista, "de" | "ate">): string {
  return b.de === b.ate ? diaCurto(b.de) : `${diaCurto(b.de)} a ${diaCurto(b.ate)}`;
}

/** "Dia inteiro" ou "14h00 às 16h00". */
export function faixaEmTexto(b: Pick<BloqueioDaLista, "diaInteiro" | "faixaInicio" | "faixaFim">): string {
  return b.diaInteiro || !b.faixaInicio || !b.faixaFim ? "Dia inteiro" : `${b.faixaInicio.replace(":", "h")} às ${b.faixaFim.replace(":", "h")}`;
}

/**
 * A lista dos bloqueios (E68): cartões no celular e no computador (poucos itens, com texto livre). Remover pede
 * confirmação (AlertDialog, E23); os atendimentos cancelados não voltam.
 */
export function AreaBloqueios({ bloqueios, servicos, hoje }: { bloqueios: BloqueioDaLista[]; servicos: { id: string; nome: string }[]; hoje: string }) {
  const router = useRouter();
  const [bloqueando, setBloqueando] = React.useState(false);
  const [remover, setRemover] = React.useState<BloqueioDaLista | null>(null);
  const [ocupado, setOcupado] = React.useState(false);
  const gatilho = React.useRef<HTMLButtonElement>(null);

  const confirmarRemocao = async () => {
    if (!remover) return;
    setOcupado(true);
    const r = await acaoRemoverBloqueio(remover.id).catch(() => SEM_CONEXAO);
    setOcupado(false);
    if (r.tipo === "erro") {
      toast.error(r.mensagem);
      return;
    }
    toast.success("Bloqueio removido. O horário voltou a ficar livre.");
    setRemover(null);
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="texto-corpo text-texto-secundario">Folga, manutenção ou falta do profissional: o horário bloqueado some da agenda.</p>
        {bloqueios.length > 0 ? (
          <Button ref={gatilho} className="shrink-0 rounded-full" onClick={() => setBloqueando(true)}>
            <Plus aria-hidden />
            Bloquear horário
          </Button>
        ) : null}
      </div>

      {bloqueios.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-[20px] border border-dashed border-borda-padrao px-6 py-12 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-status-neutro-fundo text-texto-secundario">
            <CalendarOff aria-hidden className="size-6" />
          </span>
          <p className="max-w-[480px] texto-corpo text-texto-secundario">Nenhum horário bloqueado de hoje em diante.</p>
          <Button ref={gatilho} variant="secundario" size="pequeno" onClick={() => setBloqueando(true)}>
            <Plus aria-hidden />
            Bloquear horário
          </Button>
        </div>
      ) : (
        <ul aria-label="Bloqueios" className="flex flex-col gap-3">
          {bloqueios.map((b) => (
            <li key={b.id} className="flex flex-col gap-3 rounded-[20px] border border-borda-padrao bg-fundo-superficie p-4 sm:flex-row sm:items-start sm:justify-between lg:p-5">
              <div className="flex min-w-0 flex-col gap-1">
                <p className="texto-corpo-destaque text-texto-primario">
                  {periodoEmTexto(b)} · {faixaEmTexto(b)}
                </p>
                <p className="texto-corpo break-words text-texto-primario">{b.motivo}</p>
                <p className="texto-pequeno text-texto-secundario">{b.servicos.join(", ")}</p>
                <p className="texto-pequeno text-texto-secundario">
                  Por {b.criadoPor}
                  {b.cancelados > 0 ? ` · ${b.cancelados === 1 ? "1 atendimento cancelado" : `${b.cancelados} atendimentos cancelados`}` : ""}
                </p>
              </div>
              {b.podeRemover ? (
                <Button variant="secundario" size="pequeno" className="shrink-0 self-start" onClick={() => setRemover(b)}>
                  Remover<span className="sr-only"> o bloqueio de {periodoEmTexto(b)}</span>
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {bloqueando ? (
        <BloquearHorario
          servicos={servicos}
          hoje={hoje}
          origem={gatilho}
          aoFechar={() => {
            setBloqueando(false);
            router.refresh();
          }}
        />
      ) : null}

      <AlertDialog open={!!remover} onOpenChange={(aberta) => !aberta && !ocupado && setRemover(null)}>
        {remover ? (
          <AlertDialogContent
            icone="/painel/icone-lixeira.svg"
            tom="perigo"
            titulo="Remover o bloqueio?"
            descricao={`${periodoEmTexto(remover)} · ${faixaEmTexto(remover)} volta a ficar livre para marcar. Os atendimentos que ele cancelou não voltam.`}
          >
            <AlertDialogFooter>
              <AlertDialogCancel asChild>
                <Button variant="secundario" size="pequeno" disabled={ocupado}>
                  Manter
                </Button>
              </AlertDialogCancel>
              <Button carregando={ocupado} variant="perigo" size="pequeno" disabled={ocupado} onClick={() => void confirmarRemocao()}>
                {ocupado ? "Aguarde…" : "Remover bloqueio"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        ) : null}
      </AlertDialog>
    </div>
  );
}
