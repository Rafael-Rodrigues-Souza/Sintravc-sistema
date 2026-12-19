import { request } from "node:http";

/**
 * Manda um corpo em pedaços, sem Content-Length (o navegador e o `request` do Playwright sempre mandam), e devolve o
 * status. É o pedido preparado do E89: o servidor tem de responder antes de receber tudo.
 */
export function pedidoEmPedacos(url: string, megabytes: number, cabecalhos: Record<string, string> = {}): Promise<number> {
  return new Promise((resolver, recusar) => {
    const pedaco = Buffer.alloc(64 * 1024, " ");
    let faltam = megabytes * 16;
    const pedido = request(url, { method: "POST", headers: cabecalhos }, (resposta) => {
      faltam = 0;
      resolver(resposta.statusCode!);
      resposta.resume();
      pedido.destroy();
    });
    pedido.on("error", recusar); // depois da resposta não muda nada: a promessa já foi resolvida
    const mandar = () => {
      while (faltam > 0) {
        faltam--;
        if (!pedido.write(pedaco)) return void pedido.once("drain", mandar);
      }
      if (!pedido.destroyed) pedido.end();
    };
    mandar();
  });
}
