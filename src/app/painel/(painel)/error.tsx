"use client";

import { EstadoDaTela } from "@/components/painel/estado-da-tela";

/**
 * 500 do painel (#63, N2, E23; Figma 293:42784): o erro de uma tela fica dentro do menu do painel, com
 * “Tentar de novo”, sem o WhatsApp do site. Se a falha for no próprio layout do painel, vale a 500 da raiz.
 */
export default function ErroNoPainel({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <EstadoDaTela icone="/painel/icone-alerta.svg" eyebrow="Erro 500" titulo="Algo deu errado nesta tela" acao={{ rotulo: "Tentar de novo", aoClicar: reset }}>
      Não foi nada que você fez. Tente de novo; se o erro continuar, avise o Administrador geral.
    </EstadoDaTela>
  );
}
