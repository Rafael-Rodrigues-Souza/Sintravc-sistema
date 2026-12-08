import { sql } from "drizzle-orm";

import { registrarAtividade } from "@/lib/atividade";
import { banco } from "@/lib/db";
import { redirecionamentoUrl } from "@/lib/db/schema";
import { conteudosNoAr, enderecosDeConteudos, PAGINAS_FIXAS } from "@/lib/site/enderecos-no-ar";

import { caminhoSemConsulta, ehAreaDoSiteNovo, ehCaminhoInterno, normalizarCaminho } from "./origem";

/** Uma linha do arquivo (D7): `linha` é o número no arquivo, para o relatório. */
export type LinhaDoArquivo = { linha: number; origem: string; destino: string };

export type RelatorioDaImportacao = {
  gravadas: number;
  /** Ficam fora: essas URLs antigas caem na 404 (E75). */
  semDestino: { linha: number; origem: string }[];
  recusadas: { linha: number; origem: string; motivo: string }[];
  /** Gravadas, mas o destino ainda não é uma página fixa nem um conteúdo no ar. */
  destinoNaoEncontrado: { linha: number; origem: string; destino: string }[];
};

/** Endereços do site novo que não são páginas, mas que um endereço antigo também não pode esconder. */
const OUTROS_DO_SITE_NOVO = ["/documentos", "/sitemap.xml", "/robots.txt"];

/**
 * Grava a lista de URLs do site antigo (B2, D7, E75). Pode rodar de novo: a mesma origem é
 * atualizada, sem duplicar. Linhas com problema ficam fora e voltam no relatório; o resto é
 * gravado numa transação, com o registro na Atividade.
 */
export async function importarRedirecionamentos(linhas: LinhaDoArquivo[]): Promise<RelatorioDaImportacao> {
  const relatorio: RelatorioDaImportacao = { gravadas: 0, semDestino: [], recusadas: [], destinoNaoEncontrado: [] };

  return banco().transaction(async (tx) => {
    const fixas = [...PAGINAS_FIXAS, ...OUTROS_DO_SITE_NOVO];
    // O destino precisa estar no ar; a origem não pode esconder nada que tenha endereço, mesmo fora do ar
    // (oculto, arquivado, agendado), porque pode voltar.
    const existe = new Set([...fixas, ...(await conteudosNoAr(tx)).map((c) => c.caminho)]);
    const protegidos = new Set([...fixas, ...(await enderecosDeConteudos(tx))]);
    const existentes = await tx.select({ origem: redirecionamentoUrl.origem, destino: redirecionamentoUrl.destino }).from(redirecionamentoUrl);

    // 1ª passada: cada linha sozinha. A mesma origem repetida no arquivo: vale a última.
    const validas = new Map<string, { linha: number; origemDigitada: string; destino: string }>();
    for (const { linha, origem: origemDigitada, destino: destinoDigitado } of linhas) {
      const recusar = (motivo: string) => relatorio.recusadas.push({ linha, origem: origemDigitada, motivo });
      const origem = normalizarCaminho(origemDigitada);
      if (!origem) {
        recusar("o endereço antigo não é um endereço");
        continue;
      }
      if (!destinoDigitado.trim()) {
        relatorio.semDestino.push({ linha, origem });
        continue;
      }
      if (!ehCaminhoInterno(destinoDigitado.trim())) {
        recusar("o destino precisa ser um caminho deste site, começando com / (ex.: /noticias/greve)");
        continue;
      }
      const destino = normalizarCaminho(destinoDigitado)!;
      // A Home só com "/" exato (ehAreaDoSiteNovo): "/?p=123" é post do site antigo.
      const caminho = caminhoSemConsulta(origem);
      if (origem !== "/" && ehAreaDoSiteNovo(origem)) {
        recusar("o endereço antigo fica numa área reservada do site novo e não pode ser redirecionado");
        continue;
      }
      if (origem === "/" || (caminho !== "/" && protegidos.has(caminho))) {
        recusar("o endereço antigo é uma página do site novo e não pode ser redirecionado");
        continue;
      }
      if (origem === destino) {
        recusar("o endereço antigo e o destino são o mesmo");
        continue;
      }
      validas.set(origem, { linha, origemDigitada, destino });
    }

    // 2ª passada: nada de cadeia (antigo → antigo → novo), nem com o que já está na tabela.
    const origens = new Set([...existentes.map((e) => e.origem), ...validas.keys()]);
    const destinosExistentes = new Set(existentes.filter((e) => !validas.has(e.origem)).map((e) => e.destino));
    const gravar: { origem: string; destino: string }[] = [];
    for (const [origem, { linha, origemDigitada, destino }] of validas) {
      if (origens.has(destino) || destinosExistentes.has(origem)) {
        relatorio.recusadas.push({ linha, origem: origemDigitada, motivo: "forma uma cadeia: o destino também é um endereço antigo" });
        continue;
      }
      if (!existe.has(caminhoSemConsulta(destino))) relatorio.destinoNaoEncontrado.push({ linha, origem, destino });
      gravar.push({ origem, destino });
    }

    relatorio.gravadas = gravar.length;
    if (gravar.length === 0) return relatorio;

    await tx
      .insert(redirecionamentoUrl)
      .values(gravar)
      .onConflictDoUpdate({
        target: redirecionamentoUrl.origem,
        set: { destino: sql`excluded.destino`, atualizadoEm: new Date() },
      });
    await registrarAtividade(tx, {
      ator: { tipo: "sistema" },
      acao: "redirecionamento.importar",
      area: "configuracoes",
      alvo: { tipo: "redirecionamento", id: "url_antiga", rotulo: "Redirecionamentos das URLs antigas" },
      detalhe: {
        gravadas: relatorio.gravadas,
        semDestino: relatorio.semDestino.length,
        recusadas: relatorio.recusadas.length,
        destinoNaoEncontrado: relatorio.destinoNaoEncontrado.length,
      },
    });
    return relatorio;
  });
}
