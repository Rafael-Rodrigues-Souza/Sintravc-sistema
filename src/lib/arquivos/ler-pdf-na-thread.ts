/**
 * Roda dentro da thread aberta pelo ler-pdf.ts, nunca no servidor. Só importa pacotes, sem "@/": nos testes, o Node
 * abre este arquivo direto.
 */
import { parentPort, workerData } from "node:worker_threads";

import type { PedidoDaThread } from "./ler-pdf";

const { bytes, tarefa, blocoMaximoBytes, codigoDoLimite } = workerData as PedidoDaThread;

/**
 * O limite de memória da thread só vale para objetos do JavaScript, e um trecho comprimido abre num Uint8Array, que
 * fica fora dele. Por isso o tamanho é conferido aqui, antes de reservar. Sai da thread em vez de dar erro, porque as
 * bibliotecas engolem o erro e continuam lendo.
 */
globalThis.Uint8Array = new Proxy(Uint8Array, {
  construct(original, argumentos, alvo) {
    if (typeof argumentos[0] === "number" && argumentos[0] > blocoMaximoBytes) process.exit(codigoDoLimite);
    return Reflect.construct(original, argumentos, alvo);
  },
});

async function contarPaginas(): Promise<number> {
  // O arquivo único da biblioteca: abre em 55 ms, contra 650 ms dos 139 arquivos soltos, e a thread abre a cada envio.
  // @ts-expect-error -- esse arquivo vem sem os tipos
  const arquivo = await import("pdf-lib/dist/pdf-lib.min.js");
  // O Node e o Next entregam a biblioteca no `default`; os scripts (tsx), direto.
  const { PDFDocument }: typeof import("pdf-lib") = arquivo.default ?? arquivo;
  return (await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })).getPageCount();
}

async function lerTexto(paginasMaximas: number): Promise<string> {
  const { getDocumentProxy } = await import("unpdf");
  const doc = await getDocumentProxy(bytes);
  const partes: string[] = [];
  for (let numero = 1; numero <= Math.min(doc.numPages, paginasMaximas); numero++) {
    const pagina = await doc.getPage(numero);
    const conteudo = await pagina.getTextContent();
    partes.push(conteudo.items.map((item) => ("str" in item ? item.str : "")).join(" "));
    pagina.cleanup();
  }
  return partes.join("\n\n");
}

// Sem `await` solto: os scripts (tsx) não aceitam. O erro da leitura sobe para o ler-pdf.ts.
void (tarefa.tipo === "paginas" ? contarPaginas() : lerTexto(tarefa.paginasMaximas)).then((lido) => parentPort!.postMessage(lido));
