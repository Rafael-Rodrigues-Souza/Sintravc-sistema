import type { LinhaDoArquivo } from "./importar";

/**
 * Lê o CSV da lista de URLs antigas (D7, E75): duas colunas, endereço antigo e destino, separadas
 * por vírgula ou ponto e vírgula. Aceita BOM, linhas vazias e um cabeçalho (primeira linha sem "/").
 * shortcut: sem aspas, porque URLs não têm vírgula; se o arquivo do sindicato vier com aspas,
 * a linha é recusada e aí vale trocar por um leitor de CSV de verdade.
 */
export function lerCsv(texto: string): { linhas: LinhaDoArquivo[]; erros: { linha: number; motivo: string }[] } {
  const linhas: LinhaDoArquivo[] = [];
  const erros: { linha: number; motivo: string }[] = [];
  texto
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .forEach((bruta, i) => {
      const linha = i + 1;
      if (!bruta.trim()) return;
      if (bruta.includes('"')) {
        erros.push({ linha, motivo: "tem aspas; salve o arquivo sem aspas" });
        return;
      }
      const [origem = "", destino = "", ...sobra] = bruta.split(/[;,]/).map((c) => c.trim());
      if (linha === 1 && !origem.includes("/")) return; // cabeçalho
      if (sobra.some(Boolean)) {
        erros.push({ linha, motivo: "tem mais de duas colunas" });
        return;
      }
      linhas.push({ linha, origem, destino });
    });
  return { linhas, erros };
}
