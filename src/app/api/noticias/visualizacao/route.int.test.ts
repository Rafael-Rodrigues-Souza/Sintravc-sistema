import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { corpoEmPedacos } from "@/testes/corpo-em-pedacos";

import { POST } from "./route";

const pedido = (body: BodyInit, headers: HeadersInit = {}) =>
  new Request("http://localhost:3000/api/noticias/visualizacao", { method: "POST", headers, body, duplex: "half" } as RequestInit);

describe("POST /api/noticias/visualizacao (T17, E89)", () => {
  it("o aviso normal do navegador: 204", async () => {
    expect((await POST(pedido(JSON.stringify({ id: randomUUID() })))).status).toBe(204);
  });

  it("corpo que não é o esperado: 400", async () => {
    expect((await POST(pedido("{"))).status).toBe(400);
    expect((await POST(pedido(JSON.stringify({ id: "x" })))).status).toBe(400);
  });

  it.each([
    ["sem Content-Length", {}],
    ["com Content-Length falso", { "content-length": "50" }],
    ["com o Content-Length certo", { "content-length": String(5 * 1024 * 1024) }],
  ])("corpo de 5 MB %s: 413, e a leitura para", async (_caso, cabecalhos) => {
    const { fluxo, lidos } = corpoEmPedacos(5 * 1024 * 1024);
    expect((await POST(pedido(fluxo, cabecalhos))).status).toBe(413);
    expect(lidos()).toBeLessThanOrEqual(128 * 1024);
  });

  it("JSON válido acima de 1 KB: 413", async () => {
    expect((await POST(pedido(JSON.stringify({ id: randomUUID() }) + " ".repeat(1024)))).status).toBe(413);
  });
});
