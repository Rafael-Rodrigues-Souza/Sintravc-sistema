import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { pessoaEquipe } from "@/lib/db/schema";
import { jpgComGps } from "@/testes/arquivos/gerar";
import { armazenamentoEmMemoria } from "@/testes/armazenamento-memoria";
import { sessaoComPessoaDe } from "@/testes/sessao";

import { removerFoto } from "./gravar";
import { tratarEnvioDaFoto, tratarPedidoDaFoto } from "./rota-foto";

const URL_SITE = "http://localhost:3000";

async function envio(opcoes: { cookie?: string; origin?: string | null; bytes?: Uint8Array; contentLength?: string }) {
  const corpo = new FormData();
  corpo.set("arquivo", new File([(opcoes.bytes ?? (await jpgComGps(800, 600))).slice()], "IMG_0001.jpg", { type: "image/jpeg" }));
  const cabecalhos = new Headers();
  if (opcoes.cookie) cabecalhos.set("cookie", opcoes.cookie);
  if (opcoes.origin !== null) cabecalhos.set("origin", opcoes.origin ?? URL_SITE);
  const request = new Request(`${URL_SITE}/api/equipe/foto`, { method: "POST", headers: cabecalhos, body: corpo });
  // O navegador manda o Content-Length, mas o Request do Node não mostra: aqui ele vai à mão.
  const comTamanho = new Headers(request.headers);
  comTamanho.set("content-length", opcoes.contentLength ?? String((opcoes.bytes?.byteLength ?? 512 * 1024) + 512));
  return new Request(request, { headers: comTamanho });
}

const pedido = (endereco: string, cookie?: string) =>
  new Request(`${URL_SITE}${endereco}`, { headers: cookie ? { cookie } : {} });
const arquivoDe = (endereco: string) => endereco.split("/").at(-1)!;

/** Envia uma foto pela rota e devolve o endereço dela. */
async function enviarFoto(cookie: string, armazenamento: ReturnType<typeof armazenamentoEmMemoria>["armazenamento"]) {
  const resposta = await tratarEnvioDaFoto(await envio({ cookie }), { urlSite: URL_SITE, armazenamento });
  expect(resposta.status).toBe(201);
  return ((await resposta.json()) as { foto: string }).foto;
}

describe("POST /api/equipe/foto (E78)", () => {
  it("a pessoa logada envia a própria foto: 201 com o endereço, e a foto fica na pessoa", async () => {
    const { cookie, id } = await sessaoComPessoaDe("ATD");
    const { armazenamento } = armazenamentoEmMemoria();

    const foto = await enviarFoto(cookie, armazenamento);

    expect(foto).toMatch(new RegExp(`^/api/equipe/foto/${id}-[0-9a-f]{16}\\.webp$`));
    const [p] = await banco().select({ imagem: pessoaEquipe.imagem }).from(pessoaEquipe).where(eq(pessoaEquipe.id, id));
    expect(p!.imagem).toBe(`perfil/${arquivoDe(foto)}`);
  });

  it("sem sessão: 401; Origin de outro site: 403", async () => {
    expect((await tratarEnvioDaFoto(await envio({}), { urlSite: URL_SITE })).status).toBe(401);
    const { cookie } = await sessaoComPessoaDe("COM");
    expect((await tratarEnvioDaFoto(await envio({ cookie, origin: "https://golpe.example" }), { urlSite: URL_SITE })).status).toBe(403);
  });

  it("acima de 5 MB: 413, sem ler o arquivo; formato errado: 422", async () => {
    const { cookie } = await sessaoComPessoaDe("COM");
    const grande = await tratarEnvioDaFoto(await envio({ cookie, contentLength: String(6 * 1024 * 1024) }), { urlSite: URL_SITE });
    expect(grande.status).toBe(413);
    expect(await grande.json()).toEqual({ erro: "Envie uma foto em JPG, PNG, WebP ou HEIC de até 5 MB." });

    const texto = await tratarEnvioDaFoto(await envio({ cookie, bytes: new TextEncoder().encode("não é foto") }), { urlSite: URL_SITE });
    expect(texto.status).toBe(422);
  });
});

describe("GET /api/equipe/foto/<arquivo> (E78)", () => {
  it("a dona recebe a foto em WebP, com cache só no navegador dela", async () => {
    const { cookie } = await sessaoComPessoaDe("COM");
    const { armazenamento } = armazenamentoEmMemoria();
    const foto = await enviarFoto(cookie, armazenamento);

    const resposta = await tratarPedidoDaFoto(pedido(foto, cookie), arquivoDe(foto), { armazenamento });

    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("content-type")).toBe("image/webp");
    expect(resposta.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect((await resposta.arrayBuffer()).byteLength).toBeGreaterThan(0);
  });

  it("sem sessão: 401", async () => {
    const { cookie } = await sessaoComPessoaDe("COM");
    const { armazenamento } = armazenamentoEmMemoria();
    const foto = await enviarFoto(cookie, armazenamento);
    expect((await tratarPedidoDaFoto(pedido(foto), arquivoDe(foto), { armazenamento })).status).toBe(401);
  });

  it("outra pessoa da equipe, mesmo o ADM: 404, como se a foto não existisse", async () => {
    const dona = await sessaoComPessoaDe("COM");
    const adm = await sessaoComPessoaDe("ADM");
    const { armazenamento } = armazenamentoEmMemoria();
    const foto = await enviarFoto(dona.cookie, armazenamento);

    expect((await tratarPedidoDaFoto(pedido(foto, adm.cookie), arquivoDe(foto), { armazenamento })).status).toBe(404);
  });

  it("endereço antigo, depois de trocar ou remover: 404", async () => {
    const { cookie, id } = await sessaoComPessoaDe("COM");
    const { armazenamento } = armazenamentoEmMemoria();
    const primeira = await enviarFoto(cookie, armazenamento);
    const segunda = await enviarFoto(cookie, armazenamento);

    expect((await tratarPedidoDaFoto(pedido(primeira, cookie), arquivoDe(primeira), { armazenamento })).status).toBe(404);

    await removerFoto(id, { quem: { tipo: "equipe", id, perfil: "COM" }, armazenamento });
    expect((await tratarPedidoDaFoto(pedido(segunda, cookie), arquivoDe(segunda), { armazenamento })).status).toBe(404);
  });

  it("nome fora do formato (caminho de outro arquivo): 404", async () => {
    const { cookie } = await sessaoComPessoaDe("COM");
    for (const arquivo of ["..%2Fmidia%2Fx.png", "x.webp", "midia.pdf"]) {
      expect((await tratarPedidoDaFoto(pedido(`/api/equipe/foto/${arquivo}`, cookie), arquivo)).status).toBe(404);
    }
  });
});
