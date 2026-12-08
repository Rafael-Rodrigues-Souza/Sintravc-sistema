import type { Metadata } from "next";

import { LINKS } from "@/components/site/navegacao";
import { PaginaLegal } from "@/components/site/pagina-legal";
import { TERMOS_DE_USO } from "@/conteudo/juridico";
import { metadadosDaPagina } from "@/lib/site/metadados";

export const metadata: Metadata = metadadosDaPagina({ titulo: "Termos de uso", descricao: "Regras de uso do site do SINTRAVC.", caminho: "/termos-de-uso" });

/** Termos de uso (RF09, RN45): sem frame no Figma, no mesmo modelo da Política (D6). */
export default function PaginaTermos() {
  return <PaginaLegal titulo={LINKS.termos.rotulo} href={LINKS.termos.href} texto={TERMOS_DE_USO} />;
}
