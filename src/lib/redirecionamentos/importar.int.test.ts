import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import { enderecoPublicoDoConteudo } from "@/lib/conteudos/enderecos";
import { publicarNoticia } from "@/lib/conteudos/publicar";
import { banco } from "@/lib/db";
import { redirecionamentoUrl } from "@/lib/db/schema";
import { filaEmMemoria } from "@/lib/tarefas/fila";
import { pessoaDaEquipe } from "@/testes/equipe";
import { atividadesDe, noticiaCompleta, rascunhoSalvo } from "@/testes/noticias";
import { conteudoGravado, criadosDaVisaoGeral } from "@/testes/visao-geral";

import { importarRedirecionamentos, type LinhaDoArquivo } from "./importar";

const MOTIVO_AREA_RESERVADA = "o endereço antigo fica numa área reservada do site novo e não pode ser redirecionado";

const criados = criadosDaVisaoGeral();

// A tabela é global: cada teste começa e termina sem redirecionamentos.
afterEach(async () => {
  await banco().delete(redirecionamentoUrl);
  await criados.apagar();
});

const linhas = (...pares: [string, string][]): LinhaDoArquivo[] => pares.map(([origem, destino], i) => ({ linha: i + 1, origem, destino }));

async function gravados() {
  return banco()
    .select({ origem: redirecionamentoUrl.origem, destino: redirecionamentoUrl.destino })
    .from(redirecionamentoUrl)
    .orderBy(redirecionamentoUrl.origem);
}

async function noticiaNoAr(titulo: string) {
  const quem = await pessoaDaEquipe("COM");
  const { id, revisao } = await rascunhoSalvo(quem, await noticiaCompleta({ titulo }));
  const r = await publicarNoticia({ id, revisaoBase: revisao }, { quem, fila: filaEmMemoria().fila });
  return `/noticias/${(r as { slug: string }).slug}`;
}

describe("importarRedirecionamentos (B2, D7, E75)", () => {
  it("grava com 301 e, rodando de novo, atualiza sem duplicar", async () => {
    await importarRedirecionamentos(linhas(["https://sintravc.org.br/antiga.html", "/contato"], ["/?p=12", "/noticias"]));
    const r = await importarRedirecionamentos(linhas(["/antiga.html/", "/comunicados"]));

    expect(r.gravadas).toBe(1);
    expect(await gravados()).toEqual([
      { origem: "/?p=12", destino: "/noticias" },
      { origem: "/antiga.html", destino: "/comunicados" },
    ]);
  });

  it("o destino só pode ser um caminho deste site", async () => {
    const r = await importarRedirecionamentos(
      linhas(["/a", "https://outro.com/x"], ["/b", "//outro.com/x"], ["/c", "/\\outro.com"], ["/d", "noticias"]),
    );

    expect(r.gravadas).toBe(0);
    expect(r.recusadas.map((x) => x.origem)).toEqual(["/a", "/b", "/c", "/d"]);
    expect(r.recusadas[0]!.motivo).toMatch(/caminho deste site/);
    expect(await gravados()).toEqual([]);
  });

  it("não deixa um endereço antigo esconder uma página do site novo", async () => {
    const publicada = await noticiaNoAr(`Notícia no ar ${randomUUID().slice(0, 6)}`);

    const r = await importarRedirecionamentos(
      linhas(
        ["/", "/contato"],
        ["/painel", "/contato"],
        ["/painel/entrar", "/contato"],
        ["/api/saude", "/contato"],
        ["/_next/static/x.js", "/contato"],
        ["/sindicato/diretoria/", "/contato"],
        ["/documentos", "/contato"],
        ["/sitemap.xml", "/contato"],
        [publicada, "/contato"],
        ["/noticias/antiga-que-nao-existe", "/contato"],
      ),
    );

    expect(r.recusadas.map((x) => x.origem)).toEqual([
      "/",
      "/painel",
      "/painel/entrar",
      "/api/saude",
      "/_next/static/x.js",
      "/sindicato/diretoria/",
      "/documentos",
      "/sitemap.xml",
      publicada,
    ]);
    const motivo = (origem: string) => r.recusadas.find((x) => x.origem === origem)!.motivo;
    for (const pagina of ["/", "/sindicato/diretoria/", "/documentos", "/sitemap.xml", publicada]) {
      expect(motivo(pagina), pagina).toBe("o endereço antigo é uma página do site novo e não pode ser redirecionado");
    }
    for (const reservada of ["/painel", "/painel/entrar", "/api/saude", "/_next/static/x.js"]) {
      expect(motivo(reservada), reservada).toBe(MOTIVO_AREA_RESERVADA);
    }
    expect(await gravados()).toEqual([{ origem: "/noticias/antiga-que-nao-existe", destino: "/contato" }]);
  });

  it("recusa a origem que o proxy nunca vê (arquivos do site, logos e ícones)", async () => {
    const r = await importarRedirecionamentos(
      linhas(["/site/antiga.html", "/contato"], ["/marca/logo.png", "/contato"], ["/icon.png", "/contato"], ["/apple-icon.png", "/contato"], ["/sitezinho", "/contato"]),
    );

    expect(r.recusadas.map((x) => x.origem)).toEqual(["/site/antiga.html", "/marca/logo.png", "/icon.png", "/apple-icon.png"]);
    expect(r.recusadas.every((x) => x.motivo === MOTIVO_AREA_RESERVADA)).toBe(true);
    expect((await gravados()).map((g) => g.origem)).toEqual(["/sitezinho"]);
  });

  it("não deixa um endereço antigo esconder um conteúdo que pode voltar ao ar (oculto, arquivado, agendado)", async () => {
    const autor = await pessoaDaEquipe("ADM");
    const enderecos: string[] = [];
    for (const [tipo, estado] of [["noticia", "oculto"], ["edital", "arquivado"], ["acordo", "agendado"]] as const) {
      const slug = `volta-${randomUUID().slice(0, 8)}`;
      await conteudoGravado(criados, autor, { tipo, estado, slug, versao: 1, jaPublicado: true, publicadoEm: new Date() });
      enderecos.push(enderecoPublicoDoConteudo(tipo, slug));
    }

    const r = await importarRedirecionamentos(linhas(...enderecos.map((e): [string, string] => [e, "/contato"])));

    expect(r.recusadas.map((x) => x.origem)).toEqual(enderecos);
    expect(await gravados()).toEqual([]);
  });

  it("recusa origem igual ao destino e cadeia, também com o que já estava gravado", async () => {
    await importarRedirecionamentos(linhas(["/velha", "/contato"]));

    const r = await importarRedirecionamentos(
      linhas(["/igual", "/igual/"], ["/a", "/b"], ["/b", "/contato"], ["/contato-antigo", "/velha"], ["/outra", "/contato"]),
    );

    expect(r.recusadas).toEqual([
      { linha: 1, origem: "/igual", motivo: expect.stringMatching(/mesmo/) },
      { linha: 2, origem: "/a", motivo: expect.stringMatching(/cadeia/) },
      { linha: 4, origem: "/contato-antigo", motivo: expect.stringMatching(/cadeia/) },
    ]);
    expect((await gravados()).map((g) => g.origem)).toEqual(["/b", "/outra", "/velha"]);
  });

  it("sem destino fica fora e vai para a 404; destino que não existe entra com aviso", async () => {
    const publicada = await noticiaNoAr(`Destino que existe ${randomUUID().slice(0, 6)}`);

    const r = await importarRedirecionamentos(
      linhas(["/sem-destino.html", ""], ["/vai-pra-noticia", publicada], ["/vai-pro-nada", "/noticias/nao-existe"], ["/vai-pra-lista", "/noticias?pagina=2"]),
    );

    expect(r.semDestino).toEqual([{ linha: 1, origem: "/sem-destino.html" }]);
    expect(r.destinoNaoEncontrado).toEqual([{ linha: 3, origem: "/vai-pro-nada", destino: "/noticias/nao-existe" }]);
    expect((await gravados()).map((g) => g.origem)).toEqual(["/vai-pra-lista", "/vai-pra-noticia", "/vai-pro-nada"]);
  });

  it("registra na Atividade, com as contagens, na mesma transação", async () => {
    await importarRedirecionamentos(linhas(["/x1", "/contato"], ["/x2", "/nao-existe"], ["/x3", ""], ["/", "/contato"]));

    expect((await atividadesDe("url_antiga")).at(-1)).toEqual({
      acao: "redirecionamento.importar",
      atorTipo: "sistema",
      atorId: null,
      motivo: null,
      detalhe: { gravadas: 2, semDestino: 1, recusadas: 1, destinoNaoEncontrado: 1 },
    });
  });

  it("a origem com acento é gravada como o navegador pede", async () => {
    await importarRedirecionamentos(linhas(["/notícias/ação", "/noticias"]));

    expect((await gravados())[0]!.origem).toBe(new URL("https://x/notícias/ação").pathname);
  });
});

describe("endereço de notícia nova não colide com endereço antigo (E75)", () => {
  it("se um endereço antigo já usa o caminho, a notícia ganha o próximo número", async () => {
    const titulo = `Assembleia antiga ${randomUUID().slice(0, 6)}`;
    const base = titulo.toLowerCase().replace(/ /g, "-");
    await importarRedirecionamentos(linhas([`/noticias/${base}`, "/noticias"]));

    expect(await noticiaNoAr(titulo)).toBe(`/noticias/${base}-2`);
  });
});
