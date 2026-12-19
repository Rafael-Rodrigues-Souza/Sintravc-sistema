/**
 * Lê o corpo do pedido em pedaços e para no limite: null quando passa dele (E89). O Content-Length só serve
 * para recusar antes de ler. Ele pode faltar ou mentir, então quem decide são os bytes que chegam.
 */
export async function lerCorpoAte(request: Request, limiteBytes: number): Promise<Buffer<ArrayBuffer> | null> {
  if (Number(request.headers.get("content-length")) > limiteBytes) return null;
  if (!request.body) return Buffer.alloc(0);
  const leitor = request.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) return Buffer.concat(partes, total);
    total += value.byteLength;
    if (total > limiteBytes) {
      leitor.cancel().catch(() => {}); // sem esperar: a resposta de recusa sai logo
      return null;
    }
    partes.push(value);
  }
}
