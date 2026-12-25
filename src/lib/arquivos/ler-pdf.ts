import { Worker } from "node:worker_threads";

/**
 * Lê um PDF enviado numa thread separada, com limite de memória e de tempo (#152, E95). Um PDF de poucos KB pode
 * abrir centenas de MB ou ter páginas sem fim. Aqui, ele é cortado, e o site continua respondendo.
 * Limites técnicos, fora do Parametro (E71).
 */
const BLOCO_MAXIMO_BYTES = 32 * 1024 * 1024;
const MEMORIA_DO_JAVASCRIPT_MB = 128;
const CODIGO_DO_LIMITE = 3;

type Tarefa = { tipo: "paginas" } | { tipo: "texto"; paginasMaximas: number };

export type PedidoDaThread = { bytes: Uint8Array; tarefa: Tarefa; blocoMaximoBytes: number; codigoDoLimite: number };

/** Por que a leitura parou: passou do tempo, passou da memória ou o PDF não abre. */
export class ErroAoLerPdf extends Error {
  constructor(
    readonly motivo: "tempo" | "memoria" | "invalido",
    opcoes?: ErrorOptions,
  ) {
    super(`Leitura do PDF interrompida (${motivo}).`, opcoes);
    this.name = "ErroAoLerPdf";
  }
}

export const contarPaginasDoPdf = (bytes: Uint8Array, tempoMaximoMs: number) => naThread<number>(bytes, { tipo: "paginas" }, tempoMaximoMs);

export const lerTextoDoPdf = (bytes: Uint8Array, opcoes: { tempoMaximoMs: number; paginasMaximas: number }) =>
  naThread<string>(bytes, { tipo: "texto", paginasMaximas: opcoes.paginasMaximas }, opcoes.tempoMaximoMs);

async function naThread<T>(bytes: Uint8Array, tarefa: Tarefa, tempoMaximoMs: number): Promise<T> {
  const pedido: PedidoDaThread = { bytes, tarefa, blocoMaximoBytes: BLOCO_MAXIMO_BYTES, codigoDoLimite: CODIGO_DO_LIMITE };
  // O Turbopack só acha e empacota o arquivo da thread com o endereço escrito assim, direto no new Worker.
  const thread = new Worker(new URL("./ler-pdf-na-thread.ts", import.meta.url), {
    workerData: pedido,
    resourceLimits: { maxOldGenerationSizeMb: MEMORIA_DO_JAVASCRIPT_MB },
  });
  let relogio: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<T>((resolver, recusar) => {
      relogio = setTimeout(() => recusar(new ErroAoLerPdf("tempo")), tempoMaximoMs);
      thread.once("message", resolver);
      thread.once("error", (causa: NodeJS.ErrnoException) =>
        recusar(new ErroAoLerPdf(causa.code === "ERR_WORKER_OUT_OF_MEMORY" ? "memoria" : "invalido", { cause: causa })),
      );
      thread.once("exit", (codigo) => recusar(new ErroAoLerPdf(codigo === CODIGO_DO_LIMITE ? "memoria" : "invalido")));
    });
  } finally {
    clearTimeout(relogio);
    await thread.terminate();
  }
}
