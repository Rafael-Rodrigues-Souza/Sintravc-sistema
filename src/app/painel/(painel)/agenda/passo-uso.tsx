"use client";

import { Alerta } from "@/components/ui/alerta";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { UsoDaPessoa } from "@/lib/agenda/contagens";
import { diaCurto, horaFalada, MOTIVO_EXCECAO_MAXIMO } from "@/lib/agenda/regras";
import { bahiaEmCampos, dataNaBahia } from "@/lib/datas";
import { cn } from "@/lib/utils";

/** Já tem um horário confirmado no futuro neste serviço (RN25): não há exceção, só avisa. */
export function AvisoDeAtivo({ uso, pessoa, servico }: { uso: UsoDaPessoa | null; pessoa: string; servico: string | undefined }) {
  if (!uso?.ativoEm || !servico) return null;
  return (
    <Alerta tipo="aviso" titulo="Já tem horário marcado neste serviço">
      {pessoa} tem {servico} em {diaCurto(bahiaEmCampos(new Date(uso.ativoEm)).data)} às {horaFalada(uso.ativoEm)}. Só dá para marcar outro depois desse.
    </Alerta>
  );
}

/** O limite do mês foi atingido (RN26): a exceção pede o motivo, que vai para a Atividade (RN33; Figma 243:36540). */
export function ExcecaoAoLimite({
  uso,
  pessoa,
  servico,
  motivo,
  erro,
  aoMudar,
}: {
  uso: UsoDaPessoa | null;
  pessoa: string;
  servico: string | undefined;
  motivo: string;
  erro?: string;
  aoMudar: (motivo: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-[16px] bg-status-aviso-fundo p-4">
      <p className="texto-corpo-destaque text-status-aviso-texto">
        {uso && uso.limiteMensal !== null
          ? `Limite do mês atingido: ${pessoa} usou ${uso.usadosNoMes} de ${uso.limiteMensal} em ${servico ?? "este serviço"}.`
          : "O limite do mês foi atingido."}
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="agenda-motivo">Motivo da exceção *</Label>
        <Textarea
          id="agenda-motivo"
          rows={3}
          maxLength={MOTIVO_EXCECAO_MAXIMO}
          value={motivo}
          placeholder="Ex.: retorno pedido pelo médico"
          aria-invalid={erro ? true : undefined}
          aria-describedby="agenda-motivo-ajuda"
          onChange={(e) => aoMudar(e.target.value)}
        />
        <p id="agenda-motivo-ajuda" className={cn("texto-pequeno", erro ? "text-status-perigo-texto" : "text-texto-secundario")}>
          {erro ?? "O motivo fica registrado na Atividade."}
        </p>
      </div>
    </div>
  );
}

/**
 * A pessoa está suspensa por faltas (RN31, E68). O ADM geral e o ADM Atendimento marcam com motivo, que vai
 * para a Atividade; o Atendimento vê o aviso e o botão fica travado (o servidor também recusa).
 */
export function AvisoDeSuspensao({
  suspensaAte,
  pessoa,
  podeExcecao,
  motivo,
  erro,
  aoMudar,
}: {
  suspensaAte: string | null;
  pessoa: string;
  podeExcecao: boolean;
  motivo: string;
  erro?: string;
  aoMudar: (motivo: string) => void;
}) {
  if (!suspensaAte) return null;
  const titulo = `${pessoa} está suspensa por faltas até ${dataNaBahia(new Date(suspensaAte))}`;
  if (!podeExcecao) {
    return (
      <Alerta tipo="aviso" titulo={titulo}>
        Só o Administrador geral ou o ADM Atendimento pode marcar durante a suspensão.
      </Alerta>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-[16px] bg-status-aviso-fundo p-4">
      <p className="texto-corpo-destaque text-status-aviso-texto">{titulo}.</p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="agenda-motivo-suspensao">Motivo para marcar durante a suspensão *</Label>
        <Textarea
          id="agenda-motivo-suspensao"
          rows={3}
          maxLength={MOTIVO_EXCECAO_MAXIMO}
          value={motivo}
          placeholder="Ex.: a falta foi por doença, com atestado"
          aria-invalid={erro ? true : undefined}
          aria-describedby="agenda-motivo-suspensao-ajuda"
          onChange={(e) => aoMudar(e.target.value)}
        />
        <p id="agenda-motivo-suspensao-ajuda" className={cn("texto-pequeno", erro ? "text-status-perigo-texto" : "text-texto-secundario")}>
          {erro ?? "O motivo fica registrado na Atividade."}
        </p>
      </div>
    </div>
  );
}
