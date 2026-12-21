"use client";

import { useActionState, useEffect } from "react";

import { comConexao } from "@/components/painel/sem-conexao";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";

import { acaoEntrarComGoogle, type EstadoDoFormulario } from "../acoes";

/** Entrar com Google (E91): alternativa ao e-mail e senha, abaixo do formulário. */
export function EntrarComGoogle({ voltar }: { voltar: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoDoFormulario, FormData>(comConexao(acaoEntrarComGoogle), {});

  // Quem volta do Google pelo "voltar" do navegador recebe a página guardada, com o botão ainda girando.
  useEffect(() => {
    const aoVoltar = (evento: PageTransitionEvent) => evento.persisted && window.location.reload();
    window.addEventListener("pageshow", aoVoltar);
    return () => window.removeEventListener("pageshow", aoVoltar);
  }, []);

  return (
    <form action={enviar} className="flex flex-col gap-[18px]">
      <input type="hidden" name="voltar" value={voltar} />
      <p className="flex items-center gap-3 texto-pequeno text-texto-secundario before:h-px before:flex-1 before:bg-borda-padrao after:h-px after:flex-1 after:bg-borda-padrao">
        ou
      </p>
      {estado.erro ? (
        <Alerta tipo="erro" titulo="Não foi possível abrir o Google">
          {estado.erro}
        </Alerta>
      ) : null}
      <Button type="submit" variant="secundario" className="w-full" carregando={enviando} disabled={enviando}>
        {/* As cores são da marca do Google: imagem, e não o ícone que segue a cor do texto. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/painel/google.svg" alt="" aria-hidden width={18} height={18} />
        {enviando ? "Abrindo o Google…" : "Entrar com Google"}
      </Button>
    </form>
  );
}
