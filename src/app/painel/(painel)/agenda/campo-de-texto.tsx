"use client";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MENSAGEM_MAXIMO } from "@/lib/agenda/atendimento-limites";
import { MOTIVO_EXCECAO_MAXIMO } from "@/lib/agenda/regras";
import { cn } from "@/lib/utils";

/**
 * Um campo de texto do dia a dia da agenda (E68): o motivo (obrigatório, até 500 letras) ou a mensagem para a
 * pessoa (até 1.000). Mostra quantas letras faltam e o erro embaixo, ligado por `aria-describedby` (E23).
 */
export function CampoDeTexto({
  id,
  rotulo,
  valor,
  aoMudar,
  ajuda,
  erro,
  tipo = "motivo",
  linhas = 3,
  placeholder,
}: {
  id: string;
  rotulo: string;
  valor: string;
  aoMudar: (valor: string) => void;
  ajuda?: string;
  erro?: string;
  tipo?: "motivo" | "mensagem";
  linhas?: number;
  placeholder?: string;
}) {
  const maximo = tipo === "motivo" ? MOTIVO_EXCECAO_MAXIMO : MENSAGEM_MAXIMO;
  const idAjuda = `${id}-ajuda`;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{rotulo}</Label>
      <Textarea
        id={id}
        rows={linhas}
        maxLength={maximo}
        value={valor}
        placeholder={placeholder}
        aria-invalid={erro ? true : undefined}
        aria-describedby={idAjuda}
        onChange={(e) => aoMudar(e.target.value)}
      />
      <p id={idAjuda} className={cn("flex justify-between gap-3 texto-pequeno", erro ? "text-status-perigo-texto" : "text-texto-secundario")}>
        <span>{erro ?? ajuda}</span>
        <span aria-hidden className="shrink-0 tabular-nums text-texto-terciario">
          {valor.length}/{maximo}
        </span>
      </p>
    </div>
  );
}
