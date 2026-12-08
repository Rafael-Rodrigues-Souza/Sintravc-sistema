import type { Metadata } from "next";

import { LINKS } from "@/components/site/navegacao";
import { PaginaLegal } from "@/components/site/pagina-legal";
import { POLITICA_DE_PRIVACIDADE } from "@/conteudo/juridico";
import { metadadosDaPagina } from "@/lib/site/metadados";

export const metadata: Metadata = metadadosDaPagina({ titulo: "Política de privacidade", descricao: "Como o SINTRAVC trata os seus dados.", caminho: "/politica-de-privacidade" });

/** Política de privacidade (Figma 159:8912 / 159:9121; RF09, RN45). Texto do advogado (D6, D9). */
export default function PaginaPolitica() {
  return <PaginaLegal titulo={LINKS.politica.rotulo} href={LINKS.politica.href} texto={POLITICA_DE_PRIVACIDADE} />;
}
