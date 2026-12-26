import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { publicarNoticia } from "@/lib/conteudos/publicar";
import { banco } from "@/lib/db";
import { visualizacaoDiaria } from "@/lib/db/schema";
import { filaEmMemoria } from "@/lib/tarefas/fila";
import { corpoEmPedacos } from "@/testes/corpo-em-pedacos";
import { pessoaDaEquipe } from "@/testes/equipe";
import { noticiaCompleta, rascunhoSalvo } from "@/testes/noticias";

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

  describe("limite por conexão (E95)", () => {
    const totalDe = async (id: string) =>
      (await banco().select({ total: visualizacaoDiaria.total }).from(visualizacaoDiaria).where(eq(visualizacaoDiaria.conteudoId, id)))[0]?.total ?? 0;
    const ver = (id: string, ip?: string) => POST(pedido(JSON.stringify({ id }), ip ? { "x-forwarded-for": ip } : {}));
    async function noAr() {
      const quem = await pessoaDaEquipe("COM");
      const { id, revisao } = await rascunhoSalvo(quem, await noticiaCompleta());
      await publicarNoticia({ id, revisaoBase: revisao }, { quem, fila: filaEmMemoria().fila });
      return id;
    }

    it("a mesma conexão soma até 3 por notícia no dia, e a resposta continua 204", async () => {
      const [id, outra] = [await noAr(), await noAr()];
      // Ao mesmo tempo, para o limite valer também com pedidos simultâneos.
      const respostas = await Promise.all(Array.from({ length: 10 }, () => ver(id, "203.0.113.7")));
      expect(new Set(respostas.map((r) => r.status))).toEqual(new Set([204]));
      expect(await totalDe(id)).toBe(3);

      await ver(outra, "203.0.113.7");
      expect(await totalDe(outra)).toBe(1);
      await ver(id, "203.0.113.8");
      expect(await totalDe(id)).toBe(4);
    });

    it("IPv6: trocar o final do endereço é a mesma conexão", async () => {
      const id = await noAr();
      for (let n = 1; n <= 5; n++) await ver(id, `2001:db8:1:2::${n}`);
      expect(await totalDe(id)).toBe(3);
    });

    it("sem endereço conhecido, conta sem limite", async () => {
      const id = await noAr();
      for (let n = 0; n < 5; n++) await ver(id);
      expect(await totalDe(id)).toBe(5);
    });
  });
});
