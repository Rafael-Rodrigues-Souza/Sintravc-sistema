import "./carregar-env";

import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";

import { fecharBanco } from "@/lib/db";
import { lerCsv } from "@/lib/redirecionamentos/csv";
import { importarRedirecionamentos } from "@/lib/redirecionamentos/importar";

// Carrega a lista de URLs do site antigo (D7) na tabela de redirecionamentos (B2, E75).
// Rode antes da troca do site. Pode rodar de novo: a mesma origem é atualizada.
//
// Uso: pnpm importar-redirecionamentos urls-antigas.csv
// Arquivo: duas colunas (endereço antigo, destino no site novo), separadas por vírgula ou ponto e vírgula.
const USO = "Uso: pnpm importar-redirecionamentos <arquivo.csv>";

async function main() {
  const { positionals } = parseArgs({ allowPositionals: true });
  const arquivo = positionals[0];
  if (!arquivo) {
    console.error(`Faltou o arquivo.\n${USO}`);
    process.exitCode = 1;
    return;
  }

  const { linhas, erros } = lerCsv(await readFile(arquivo, "utf8"));
  const r = await importarRedirecionamentos(linhas);

  console.log(`${r.gravadas} redirecionamento(s) gravado(s).`);
  const listar = (titulo: string, itens: string[]) => {
    if (itens.length === 0) return;
    console.log(`\n${titulo} (${itens.length}):`);
    for (const item of itens) console.log(`  ${item}`);
  };
  listar(
    "Linhas com problema no arquivo, não gravadas",
    erros.map((e) => `linha ${e.linha}: ${e.motivo}`),
  );
  listar(
    "Recusadas, não gravadas",
    r.recusadas.map((e) => `linha ${e.linha}: ${e.origem} (${e.motivo})`),
  );
  listar(
    "Destino não encontrado: gravadas, mas o destino ainda não existe no site",
    r.destinoNaoEncontrado.map((e) => `linha ${e.linha}: ${e.origem} → ${e.destino}`),
  );
  listar(
    "Sem destino: não gravadas, vão para a página 404",
    r.semDestino.map((e) => `linha ${e.linha}: ${e.origem}`),
  );
}

main()
  .catch((erro: unknown) => {
    console.error("Falha ao importar. Nada foi gravado.", erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => fecharBanco());
