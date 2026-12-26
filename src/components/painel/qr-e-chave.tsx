"use client";

import { toast } from "sonner";

/** O QR code do aplicativo autenticador e a chave para digitar ou copiar (Figma 262:40216): convite, reativação e troca do aparelho. */
export function QrEChave({ chave, qrSvg }: { chave: string; qrSvg: string }) {
  const chaveEmGrupos = chave.match(/.{1,4}/g)?.join(" ") ?? chave;
  return (
    <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
      <div className="size-[150px] shrink-0 overflow-hidden rounded-[12px] border border-borda-forte bg-white p-1.5">
        {/* eslint-disable-next-line @next/next/no-img-element -- SVG gerado no servidor, em data URI */}
        <img src={qrSvg} alt="QR code para o aplicativo autenticador" width={138} height={138} />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="texto-rotulo text-texto-primario">Não consegue ler o QR code?</p>
        <p className="texto-pequeno text-texto-secundario">Digite esta chave no aplicativo:</p>
        <p className="texto-titulo-card break-words text-texto-primario" data-testid="chave-totp">
          {chaveEmGrupos}
        </p>
        <button
          type="button"
          className="alvo-toque self-start texto-rotulo text-destaque-azul underline-offset-2 hover:underline"
          onClick={async () => {
            await navigator.clipboard.writeText(chave);
            toast.success("Chave copiada.");
          }}
        >
          Copiar chave
        </button>
      </div>
    </div>
  );
}
