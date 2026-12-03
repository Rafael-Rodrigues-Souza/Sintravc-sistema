"use client";

import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import * as React from "react";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { UsoDaPessoa } from "@/lib/agenda/contagens";
import { diaCurto, horaDaGrade, horaFalada } from "@/lib/agenda/regras";
import { cn } from "@/lib/utils";

import { acaoHorariosLivres } from "./acoes";
import { MensagemDoCampo } from "./mensagem-do-campo";

export type HorarioLivre = { inicio: string; vagas: number };

/**
 * Os horários livres de um serviço num dia e o uso da pessoa (RN25, RN26), pedidos ao servidor a cada troca
 * de serviço, dia ou pessoa. A resposta fica junto da chave do pedido: a de um pedido antigo não aparece, e
 * enquanto a nova não chega `horarios` é `null` (“Carregando”). Subir `recarga` pede a lista de novo (um
 * horário lotou na hora de confirmar). As contas são as mesmas de `agendar()` (contagens.ts).
 */
export function useHorariosLivres({
  servicoId,
  dia,
  pessoaAtendidaId,
  recarga = 0,
}: {
  servicoId: string;
  dia: string;
  pessoaAtendidaId: string | null;
  recarga?: number;
}): { horarios: HorarioLivre[] | null; uso: UsoDaPessoa | null; erro: string | null } {
  const chave = servicoId && dia ? `${servicoId}|${dia}|${pessoaAtendidaId ?? ""}|${recarga}` : null;
  const [carregado, setCarregado] = React.useState<{ chave: string; horarios: HorarioLivre[]; uso: UsoDaPessoa | null; erro: string | null } | null>(null);

  React.useEffect(() => {
    if (chave === null) return;
    let valido = true;
    void acaoHorariosLivres({ servicoId, dia, pessoaAtendidaId })
      .catch(() => SEM_CONEXAO)
      .then((r) => {
        if (!valido) return;
        setCarregado(r.tipo === "erro" ? { chave, horarios: [], uso: null, erro: r.mensagem } : { chave, horarios: r.horarios, uso: r.uso, erro: null });
      });
    return () => {
      valido = false;
    };
  }, [chave, servicoId, dia, pessoaAtendidaId]);

  const atual = chave !== null && carregado?.chave === chave ? carregado : null;
  return { horarios: atual?.horarios ?? null, uso: atual?.uso ?? null, erro: atual?.erro ?? null };
}

/**
 * O passo “dia e horário livre” (E67; Figma 193:29683): o campo de data, até a antecedência máxima (RN24), e
 * os horários com lugar como um grupo de opções (setas para andar, rótulo “09h00, 1 vaga”). Só mostra o que
 * recebe: quem carrega é `useHorariosLivres`. O remarcar (#83) usa os dois com outro `prefixo`.
 */
export function EscolhaDoHorario({
  prefixo,
  servicoEscolhido,
  dia,
  hoje,
  ultimoDia,
  horarios,
  inicio,
  erro,
  aoMudarDia,
  aoEscolher,
}: {
  /** Começo dos ids dos campos (“agenda” → `agenda-dia`, `agenda-horarios`). */
  prefixo: string;
  servicoEscolhido: boolean;
  dia: string;
  hoje: string;
  ultimoDia: string;
  /** `null` enquanto carrega. */
  horarios: HorarioLivre[] | null;
  inicio: string | null;
  erro?: string;
  aoMudarDia: (dia: string) => void;
  aoEscolher: (inicio: string) => void;
}) {
  const idErro = `${prefixo}-horarios-erro`;
  return (
    <>
      <div className="flex min-w-0 flex-col gap-2">
        <Label htmlFor={`${prefixo}-dia`}>Dia *</Label>
        <Input
          id={`${prefixo}-dia`}
          type="date"
          value={dia}
          min={hoje}
          max={ultimoDia}
          required
          onChange={(e) => {
            if (e.target.value) aoMudarDia(e.target.value);
          }}
        />
        <p className="texto-pequeno text-texto-terciario">Até {diaCurto(ultimoDia)}.</p>
      </div>

      <fieldset className="flex min-w-0 flex-col gap-2 sm:col-span-2">
        <legend id={`${prefixo}-horarios-rotulo`} className="mb-2 texto-corpo-destaque text-texto-primario">
          Horários livres *
        </legend>
        {!servicoEscolhido ? (
          <p className="texto-pequeno text-texto-secundario">Escolha o serviço para ver os horários.</p>
        ) : horarios === null ? (
          <p role="status" className="texto-pequeno text-texto-secundario">
            Carregando os horários…
          </p>
        ) : horarios.length === 0 ? (
          <p role="status" className="texto-pequeno text-texto-secundario">
            Nenhum horário livre em {diaCurto(dia)}. Escolha outro dia.
          </p>
        ) : (
          <RadioGroupPrimitive.Root
            id={`${prefixo}-horarios`}
            aria-labelledby={`${prefixo}-horarios-rotulo`}
            aria-describedby={erro ? idErro : undefined}
            aria-invalid={erro ? true : undefined}
            value={inicio ?? ""}
            onValueChange={aoEscolher}
            className="flex flex-wrap gap-2"
          >
            {horarios.map((h) => (
              <RadioGroupPrimitive.Item
                key={h.inicio}
                value={h.inicio}
                aria-label={`${horaFalada(h.inicio)}${h.vagas > 1 ? `, ${h.vagas} vagas` : ", 1 vaga"}`}
                className={cn(
                  "alvo-toque flex h-12 min-w-[88px] flex-col items-center justify-center rounded-[12px] border border-borda-forte bg-fundo-superficie px-4 texto-corpo-destaque text-texto-primario tabular-nums outline-none transition-colors hover:bg-fundo-superficie-alt focus-visible:ring-[3px] focus-visible:ring-ring",
                  "data-[state=checked]:border-destaque-marinho-fixo data-[state=checked]:bg-destaque-marinho-fixo data-[state=checked]:text-texto-invertido",
                )}
              >
                {horaDaGrade(h.inicio)}
                {h.vagas > 1 ? <span className="texto-pequeno font-normal opacity-80">{h.vagas} vagas</span> : null}
              </RadioGroupPrimitive.Item>
            ))}
          </RadioGroupPrimitive.Root>
        )}
        <MensagemDoCampo id={idErro} mensagem={erro} />
      </fieldset>
    </>
  );
}
