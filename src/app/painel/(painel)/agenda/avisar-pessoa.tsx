"use client";

import { MessageCircle, Phone } from "lucide-react";

import { Alerta } from "@/components/ui/alerta";
import type { ContatoDaPessoa } from "@/lib/agenda/atendimento";
import { formatarTelefone, linkTelefone, linkWhatsApp } from "@/lib/config-site/links";
import { cn } from "@/lib/utils";

const CLASSE_DO_BOTAO =
  "alvo-toque inline-flex min-h-11 items-center justify-center gap-2 rounded-full border px-4 texto-botao outline-none focus-visible:ring-[3px] focus-visible:ring-ring";

/**
 * Ligar e WhatsApp para a pessoa (E68): o celular dela ou, no dependente sem celular, o do titular. O WhatsApp
 * abre em outra aba, com a mensagem pronta. Sem celular no cadastro, um aviso.
 */
export function BotoesDeContato({ contato, mensagem, nome, compacto = false }: { contato: ContatoDaPessoa | null; mensagem?: string; nome: string; compacto?: boolean }) {
  if (!contato) {
    return <p className="texto-pequeno text-status-aviso-texto">Sem celular no cadastro de {nome}. Avise a pessoa de outro jeito.</p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a
        href={linkTelefone(contato.celular)}
        aria-label={`Ligar para ${nome}${contato.doTitular ? " (celular do titular)" : ""}`}
        className={cn(CLASSE_DO_BOTAO, "border-borda-forte bg-fundo-superficie text-texto-primario hover:bg-fundo-superficie-alt")}
      >
        <Phone aria-hidden className="size-4" />
        {compacto ? "Ligar" : `Ligar · ${formatarTelefone(contato.celular)}`}
      </a>
      <a
        href={linkWhatsApp(`55${contato.celular}`, mensagem)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`WhatsApp para ${nome}${contato.doTitular ? " (celular do titular)" : ""}, abre em outra aba`}
        className={cn(CLASSE_DO_BOTAO, "border-status-sucesso-texto bg-status-sucesso-fundo text-status-sucesso-texto hover:brightness-95")}
      >
        <MessageCircle aria-hidden className="size-4" />
        WhatsApp
      </a>
      {contato.doTitular ? <span className="texto-pequeno text-texto-secundario">Celular do titular</span> : null}
    </div>
  );
}

/** O passo “Avisar a pessoa” depois de cancelar ou remarcar (RN28, E68): a mensagem pronta e os botões. */
export function AvisarPessoa({ titulo, contato, mensagem, nome }: { titulo: string; contato: ContatoDaPessoa | null; mensagem: string | null; nome: string }) {
  return (
    <div className="flex flex-col gap-4">
      <Alerta tipo="sucesso" titulo={titulo}>
        Agora avise {nome}. O sistema não manda mensagem sozinho.
      </Alerta>
      {mensagem ? (
        <div className="flex flex-col gap-2">
          <p className="texto-corpo-destaque text-texto-primario">Mensagem para a pessoa</p>
          <p className="rounded-[14px] bg-fundo-superficie-alt p-4 texto-corpo whitespace-pre-line text-texto-primario">{mensagem}</p>
        </div>
      ) : null}
      <BotoesDeContato contato={contato} mensagem={mensagem ?? undefined} nome={nome} />
    </div>
  );
}
