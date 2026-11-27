import { HOME_PAGINA } from "@/conteudo/site";

import { SeletorDeFiltro } from "../seletor-de-filtro";

/**
 * Filtro de Últimas notícias (E62): um seletor “Todas as categorias”, como os de Documentos e do Rádio
 * (E60, E61), no lugar dos chips do Figma. Envia sozinho pelo GET na própria Home, sem rolar a página.
 */
export function SeletorDeCategoria({
  categorias,
  atual,
  total,
}: {
  categorias: { slug: string; nome: string; total: number }[];
  atual: string | null;
  total: number;
}) {
  return (
    <SeletorDeFiltro
      acao="/"
      id="categoria-home"
      nome="categoria"
      rotulo={HOME_PAGINA.categoriaRotulo}
      rotuloDeTodas={HOME_PAGINA.todasAsCategorias}
      opcoes={categorias.map((c) => ({ valor: c.slug, nome: c.nome, total: c.total }))}
      atual={atual}
      total={total}
      rotuloDoFormulario="Filtrar as últimas notícias"
    />
  );
}
