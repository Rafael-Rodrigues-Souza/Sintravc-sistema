"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { encurtar } from "@/lib/textos";

import { acaoEncerrarComunicado } from "./acoes";

/** “Encerrar agora” fora da área Comunicados (Visão geral, E74), com a mesma confirmação (RN14). */
export function EncerrarComunicado({ id, titulo, className }: { id: string; titulo: string; className?: string }) {
  const router = useRouter();
  const [aberta, setAberta] = React.useState(false);
  const [ocupado, setOcupado] = React.useState(false);

  const confirmar = async () => {
    setOcupado(true);
    const r = await acaoEncerrarComunicado({ id }).catch(() => SEM_CONEXAO);
    setOcupado(false);
    if (r.tipo === "erro") {
      toast.error(r.mensagem, { duration: Infinity, closeButton: true });
      return;
    }
    setAberta(false);
    toast.success("Comunicado encerrado: a faixa saiu do site");
    router.refresh();
  };

  return (
    <AlertDialog open={aberta} onOpenChange={(a) => !ocupado && setAberta(a)}>
      <AlertDialogTrigger asChild>
        <Button variant="secundario" size="pequeno" className={className}>
          Encerrar agora
        </Button>
      </AlertDialogTrigger>
      <ConfirmacaoDeEncerrar titulo={titulo} ocupado={ocupado} aoConfirmar={confirmar} />
    </AlertDialog>
  );
}

/** A confirmação de “Encerrar agora” (RN14), a mesma na área Comunicados e na Visão geral (E74). */
export function ConfirmacaoDeEncerrar({ titulo, ocupado, aoConfirmar }: { titulo: string; ocupado: boolean; aoConfirmar: () => void }) {
  return (
    <AlertDialogContent
      icone="/painel/icone-alerta.svg"
      tom="perigo"
      titulo="Encerrar comunicado?"
      descricao={`A faixa “${encurtar(titulo)}” sai do site agora, antes do fim do período. O registro continua em Atividade.`}
    >
      <AlertDialogFooter>
        <AlertDialogCancel asChild>
          <Button variant="secundario" size="pequeno" disabled={ocupado}>
            Manter no ar
          </Button>
        </AlertDialogCancel>
        <Button carregando={ocupado} variant="perigo" size="pequeno" disabled={ocupado} onClick={aoConfirmar}>
          {ocupado ? "Aguarde…" : "Encerrar agora"}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}
