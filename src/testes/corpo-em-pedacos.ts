/**
 * Corpo mandado em pedaços de 64 KB, sem tamanho conhecido (como `Transfer-Encoding: chunked`). `lidos()` diz quantos
 * bytes o servidor puxou, para conferir que a leitura parou no limite (E89).
 */
export function corpoEmPedacos(total: number) {
  let lidos = 0;
  const fluxo = new ReadableStream<Uint8Array>({
    pull(controle) {
      if (lidos >= total) return controle.close();
      const pedaco = new Uint8Array(Math.min(64 * 1024, total - lidos)).fill(0x20);
      lidos += pedaco.byteLength;
      controle.enqueue(pedaco);
    },
  });
  return { fluxo, lidos: () => lidos };
}
