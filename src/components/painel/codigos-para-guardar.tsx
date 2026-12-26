"use client";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

/** Os códigos de recuperação, que aparecem uma vez só, com Baixar e Copiar (Figma 262:40453): convite, reativação e troca do aparelho. */
export function CodigosParaGuardar({ codigos }: { codigos: string[] }) {
  const texto = codigos.join("\n");

  function baixar() {
    const conteudo = [
      "SINTRAVC · Painel de gestão",
      "Códigos de recuperação da verificação em duas etapas.",
      "Cada código funciona uma vez. Guarde em um lugar seguro.",
      "",
      texto,
      "",
    ].join("\n");
    const url = URL.createObjectURL(new Blob([conteudo], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "sintravc-codigos-de-recuperacao.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <ul
        aria-label="Códigos de recuperação"
        className="grid grid-cols-1 gap-x-3 gap-y-2.5 rounded-[12px] border border-borda-padrao bg-fundo-superficie-alt p-[18px] min-[380px]:grid-cols-2"
      >
        {codigos.map((codigo) => (
          <li key={codigo} className="texto-titulo-card tracking-[1px] text-texto-primario tabular-nums">
            {codigo}
          </li>
        ))}
      </ul>

      <div className="flex gap-3">
        <Button type="button" variant="secundario" className="flex-1" onClick={baixar}>
          Baixar (.txt)
        </Button>
        <Button
          type="button"
          variant="secundario"
          className="flex-1"
          onClick={async () => {
            await navigator.clipboard.writeText(texto);
            toast.success("Códigos copiados.");
          }}
        >
          Copiar
        </Button>
      </div>
    </>
  );
}

/** A confirmação que libera o botão de terminar. */
export function GuardeiOsCodigos({ marcado, aoMudar }: { marcado: boolean; aoMudar: (marcado: boolean) => void }) {
  return (
    <div className="flex items-center gap-2.5">
      <Checkbox id="guardei" name="guardei" checked={marcado} onCheckedChange={(valor) => aoMudar(valor === true)} />
      <Label htmlFor="guardei" className="texto-pequeno text-texto-secundario">
        Guardei os códigos em um lugar seguro
      </Label>
    </div>
  );
}
