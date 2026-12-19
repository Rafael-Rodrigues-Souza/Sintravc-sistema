import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { midia } from "@/lib/db/schema";
import { armazenamentoEmMemoria } from "@/testes/armazenamento-memoria";
import { heicDeExemplo, imagem } from "@/testes/arquivos/gerar";
import { corpoEmPedacos } from "@/testes/corpo-em-pedacos";
import { sessaoDe } from "@/testes/sessao";

import { tratarEnvioMidia } from "./rota-envio";

const URL_SITE = "http://localhost:3000";
const HORA = 60 * 60 * 1000;
const MB = 1024 * 1024;

async function pedido(opcoes: { cookie?: string; origin?: string | null; arquivo?: File; contentLength?: string }) {
  const corpo = new FormData();
  if (opcoes.arquivo) corpo.set("arquivo", opcoes.arquivo);
  const cabecalhos = new Headers();
  if (opcoes.cookie) cabecalhos.set("cookie", opcoes.cookie);
  if (opcoes.origin !== null) cabecalhos.set("origin", opcoes.origin ?? URL_SITE);
  const request = new Request(`${URL_SITE}/api/midia`, { method: "POST", headers: cabecalhos, body: corpo });
  // O navegador manda o Content-Length, mas o Request do Node não mostra: aqui ele vai à mão.
  const comTamanho = new Headers(request.headers);
  comTamanho.set("content-length", opcoes.contentLength ?? String((opcoes.arquivo?.size ?? 0) + 512));
  return new Request(request, { headers: comTamanho });
}

/** Envio de 30 MB em pedaços, com os cabeçalhos dados. */
function envioEmPedacos(cookie: string, cabecalhos: Record<string, string>) {
  const { fluxo, lidos } = corpoEmPedacos(30 * MB);
  const request = new Request(`${URL_SITE}/api/midia`, {
    method: "POST",
    headers: { cookie, origin: URL_SITE, "content-type": "multipart/form-data; boundary=x", ...cabecalhos },
    body: fluxo,
    duplex: "half",
  } as RequestInit);
  return { request, lidos };
}

const png = async () => new File([await imagem("png")], "logo.png", { type: "image/png" });

describe("POST /api/midia (tratarEnvioMidia)", () => {
  it("COM com a sessão válida e o Origin do site: 201 com o id; o HEIC vira JPG", async () => {
    const cookie = await sessaoDe("COM");
    const { armazenamento } = armazenamentoEmMemoria();
    const arquivo = new File([heicDeExemplo().slice()], "IMG_0001.HEIC", { type: "application/octet-stream" });

    const resposta = await tratarEnvioMidia(await pedido({ cookie, arquivo }), { urlSite: URL_SITE, armazenamento });

    expect(resposta.status).toBe(201);
    const { id } = (await resposta.json()) as { id: string };
    const [linha] = await banco().select().from(midia).where(eq(midia.id, id));
    expect(linha).toMatchObject({ nomeArquivo: "IMG_0001.jpg", mime: "image/jpeg" });
  });

  it("sem sessão: 401", async () => {
    const resposta = await tratarEnvioMidia(await pedido({ arquivo: await png() }), { urlSite: URL_SITE });
    expect(resposta.status).toBe(401);
    expect(await resposta.json()).toEqual({ erro: "Sua sessão expirou. Entre de novo para enviar arquivos." });
  });

  it("sessão com mais de 12 h desde o login (E05): 401", async () => {
    const cookie = await sessaoDe("COM");
    const resposta = await tratarEnvioMidia(await pedido({ cookie, arquivo: await png() }), {
      urlSite: URL_SITE,
      agora: new Date(Date.now() + 13 * HORA),
    });
    expect(resposta.status).toBe(401);
  });

  it("perfil Atendimento: 403", async () => {
    const cookie = await sessaoDe("ATD");
    const resposta = await tratarEnvioMidia(await pedido({ cookie, arquivo: await png() }), { urlSite: URL_SITE });
    expect(resposta.status).toBe(403);
  });

  it.each([
    ["de outro site", "https://golpe.example"],
    ["ausente", null],
    ["com outra porta", "http://localhost:3100"],
  ])("Origin %s: 403, antes mesmo de olhar a sessão", async (_caso, origin) => {
    const cookie = await sessaoDe("ADM");
    const { armazenamento, objetos } = armazenamentoEmMemoria();
    const resposta = await tratarEnvioMidia(await pedido({ cookie, origin, arquivo: await png() }), {
      urlSite: URL_SITE,
      armazenamento,
    });
    expect(resposta.status).toBe(403);
    expect(objetos.size).toBe(0);
  });

  it("corpo acima do limite (Content-Length): 413 com a mensagem de tamanho", async () => {
    const cookie = await sessaoDe("COM");
    const resposta = await tratarEnvioMidia(
      await pedido({ cookie, arquivo: await png(), contentLength: String(20 * 1024 * 1024) }),
      { urlSite: URL_SITE },
    );
    expect(resposta.status).toBe(413);
    expect(await resposta.json()).toEqual({ erro: expect.stringContaining("10 MB") });
  });

  it("sem tamanho declarado: 411, sem ler o corpo (E89)", async () => {
    const { request, lidos } = envioEmPedacos(await sessaoDe("COM"), {});
    const resposta = await tratarEnvioMidia(request, { urlSite: URL_SITE });
    expect(resposta.status).toBe(411);
    expect(await resposta.json()).toEqual({ erro: expect.stringContaining("tamanho do arquivo") });
    expect(lidos()).toBeLessThan(MB);
  });

  it("tamanho falso: 413, e a leitura para ao passar do limite (E89)", async () => {
    const { request, lidos } = envioEmPedacos(await sessaoDe("COM"), { "content-length": "1000" });
    const resposta = await tratarEnvioMidia(request, { urlSite: URL_SITE });
    expect(resposta.status).toBe(413);
    expect(lidos()).toBeLessThan(11 * MB);
  });

  it("arquivo com exatamente o limite da Mídia ainda passa (E89)", async () => {
    const cookie = await sessaoDe("COM");
    const logo = await imagem("png");
    const bytes = new Uint8Array(10 * MB); // o PNG termina antes; o resto é enchimento
    bytes.set(logo);
    const arquivo = new File([bytes], "logo.png", { type: "image/png" });
    const { armazenamento } = armazenamentoEmMemoria();
    expect((await tratarEnvioMidia(await pedido({ cookie, arquivo }), { urlSite: URL_SITE, armazenamento })).status).toBe(201);
  });

  it("formato recusado: 422 com a mensagem de formato", async () => {
    const cookie = await sessaoDe("COM");
    const gif = new File([await imagem("gif")], "convite-assembleia.gif", { type: "image/gif" });
    const resposta = await tratarEnvioMidia(await pedido({ cookie, arquivo: gif }), { urlSite: URL_SITE });
    expect(resposta.status).toBe(422);
    expect(await resposta.json()).toEqual({ erro: expect.stringMatching(/^Formato não aceito/) });
  });

  it("sem arquivo no formulário: 400", async () => {
    const cookie = await sessaoDe("COM");
    const resposta = await tratarEnvioMidia(await pedido({ cookie }), { urlSite: URL_SITE });
    expect(resposta.status).toBe(400);
  });
});
