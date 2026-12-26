import { randomUUID } from "node:crypto";

import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { banco } from "@/lib/db";
import { categoria, midia, midiaUso, parceiro } from "@/lib/db/schema";
import { SemPermissao } from "@/lib/permissoes";
import { filaEmMemoria } from "@/lib/tarefas/fila";
import { pessoaDaEquipe } from "@/testes/equipe";
import { atividadesDe } from "@/testes/noticias";

import { filtroNoSite } from "./comum";
import {
  arquivarParceiro,
  categoriasDeBeneficios,
  excluirParceiro,
  listarParceiros,
  parceriasVencendo,
  restaurarParceiro,
  salvarParceiro,
} from "./parceiros";
import { ErroParceiro, type CamposParceiro } from "./regras";
import { parceirosDoSite, parceirosNoSite, slugDaCategoria } from "./site";
import { executarViradaDoParceiro, varrerParceiros } from "./tarefa";

/** 15/11/2026 às 10h00 na Bahia. */
const AGORA = new Date("2026-11-15T13:00:00Z");
const DOIS_MB = 2 * 1024 * 1024;

const criados = { parceiros: [] as string[], midias: [] as string[], categorias: [] as string[] };

// O endereço público dos logos (a página Benefícios mostra a imagem pela URL do armazenamento).
beforeAll(() => {
  vi.stubEnv("S3_ENDPOINT", "http://localhost:9000");
  vi.stubEnv("S3_BUCKET", "sintravc-teste");
  vi.stubEnv("S3_CHAVE_ACESSO", "teste");
  vi.stubEnv("S3_CHAVE_SECRETA", "teste-secreta");
  vi.stubEnv("S3_URL_PUBLICA", "http://localhost:9000/sintravc-teste");
});

afterAll(async () => {
  vi.unstubAllEnvs();
  if (criados.parceiros.length) {
    await banco().delete(midiaUso).where(and(eq(midiaUso.donoTipo, "parceiro"), inArray(midiaUso.donoId, criados.parceiros)));
    await banco().delete(parceiro).where(inArray(parceiro.id, criados.parceiros));
  }
  if (criados.midias.length) await banco().delete(midia).where(inArray(midia.id, criados.midias));
  if (criados.categorias.length) await banco().delete(categoria).where(inArray(categoria.id, criados.categorias));
});

async function novaCategoria(escopos: ("beneficios" | "noticias")[] = ["beneficios"]) {
  const [c] = await banco()
    .insert(categoria)
    .values({ nome: `Saúde ${randomUUID().slice(0, 8)}`, cor: "azul", ordem: 70, escopos })
    .returning({ id: categoria.id });
  criados.categorias.push(c!.id);
  return c!.id;
}

async function novoLogo(quemId: string, mais: Partial<typeof midia.$inferInsert> = {}) {
  const [m] = await banco()
    .insert(midia)
    .values({
      chaveR2: `teste/${randomUUID()}.png`,
      nomeArquivo: "logo.png",
      tipo: "imagem",
      mime: "image/png",
      bytes: 50_000,
      alt: "Logo da Farmácia Exemplo",
      enviadoPor: quemId,
      ...mais,
    })
    .returning({ id: midia.id });
  criados.midias.push(m!.id);
  return m!.id;
}

async function adm() {
  return pessoaDaEquipe("ADM");
}

async function campos(quemId: string, mais: Partial<CamposParceiro> = {}): Promise<CamposParceiro> {
  return {
    nome: `Farmácia Exemplo ${randomUUID().slice(0, 6)}`,
    descricao: "Desconto em medicamentos.",
    logoMidiaId: await novoLogo(quemId),
    categoriaId: await novaCategoria(),
    desconto: "20",
    descontoNaoDivulgado: false,
    comoUsar: "Apresente o passe físico no caixa.",
    publico: "associado_dependentes",
    comecaEm: "",
    validoAte: "",
    enderecoOuSite: "",
    ...mais,
  };
}

async function salvar(c: CamposParceiro, modo: "rascunho" | "publicar", agora = AGORA, id?: string) {
  const quem = await adm();
  const { fila, pedidosParceiro } = filaEmMemoria();
  const r = await salvarParceiro({ id, campos: c, modo }, { quem, fila, agora });
  if (!criados.parceiros.includes(r.id)) criados.parceiros.push(r.id);
  return { ...r, pedidosParceiro, quem };
}

async function linha(id: string) {
  const [l] = await banco().select().from(parceiro).where(eq(parceiro.id, id));
  return l!;
}

async function noSite(id: string, agora: Date) {
  const linhas = await banco().select({ id: parceiro.id }).from(parceiro).where(and(eq(parceiro.id, id), filtroNoSite(agora)));
  return linhas.length === 1;
}

describe("permissão (RN08: só o ADM)", () => {
  it("a Comunicação e o Atendimento não leem nem mudam parceiros, no servidor", async () => {
    const quemAdm = await adm();
    const { id } = await salvar(await campos(quemAdm.id), "rascunho");
    for (const perfil of ["COM", "ATD"] as const) {
      const quem = await pessoaDaEquipe(perfil);
      const { fila } = filaEmMemoria();
      await expect(salvarParceiro({ campos: await campos(quemAdm.id), modo: "rascunho" }, { quem, fila })).rejects.toBeInstanceOf(SemPermissao);
      await expect(listarParceiros({ quem })).rejects.toBeInstanceOf(SemPermissao);
      await expect(arquivarParceiro({ id }, { quem })).rejects.toBeInstanceOf(SemPermissao);
      await expect(restaurarParceiro({ id }, { quem })).rejects.toBeInstanceOf(SemPermissao);
      await expect(excluirParceiro({ id }, { quem })).rejects.toBeInstanceOf(SemPermissao);
      await expect(parceriasVencendo({ quem })).rejects.toBeInstanceOf(SemPermissao);
      await expect(categoriasDeBeneficios({ quem })).rejects.toBeInstanceOf(SemPermissao);
    }
  });
});

describe("salvar (CA-US28.1)", () => {
  it("publicar sem “Começa em” põe no site na hora, com a Atividade na mesma transação", async () => {
    const quem = await adm();
    const { id, situacao, pedidosParceiro } = await salvar(await campos(quem.id, { validoAte: "2026-12-31" }), "publicar");
    expect(situacao).toBe("no_site");
    const l = await linha(id);
    expect(l).toMatchObject({ estado: "publicado", jaPublicado: true, descontoPct: 20, publico: "associado_dependentes" });
    expect(l.venceEm?.toISOString()).toBe("2027-01-01T03:00:00.000Z");
    expect(await noSite(id, AGORA)).toBe(true);
    expect((await atividadesDe(id)).map((a) => a.acao)).toEqual(["parceiro.criar", "parceiro.publicar"]);
    expect(pedidosParceiro).toEqual([{ parceiroId: id, virada: "vencer", para: "2027-01-01T03:00:00.000Z" }]);
  });

  it("o rascunho fica fora do site e prende o logo pelo MidiaUso", async () => {
    const quem = await adm();
    const c = await campos(quem.id);
    const { id, pedidosParceiro } = await salvar(c, "rascunho");
    expect(await noSite(id, AGORA)).toBe(false);
    expect(pedidosParceiro).toEqual([]);
    const usos = await banco().select({ midiaId: midiaUso.midiaId }).from(midiaUso).where(and(eq(midiaUso.donoTipo, "parceiro"), eq(midiaUso.donoId, id)));
    expect(usos).toEqual([{ midiaId: c.logoMidiaId }]);
  });

  it("publicar pede logo, categoria e desconto; o rascunho, só o nome", async () => {
    const quem = await adm();
    await expect(salvar(await campos(quem.id, { logoMidiaId: "" }), "publicar")).rejects.toMatchObject({ campo: "logo" });
    await expect(salvar(await campos(quem.id, { desconto: "" }), "publicar")).rejects.toMatchObject({ campo: "desconto" });
    const { id } = await salvar(await campos(quem.id, { logoMidiaId: "", categoriaId: "", desconto: "" }), "rascunho");
    expect((await linha(id)).estado).toBe("rascunho");
  });

  it("a categoria tem de ter o escopo Benefícios", async () => {
    const quem = await adm();
    const deNoticia = await novaCategoria(["noticias"]);
    await expect(salvar(await campos(quem.id, { categoriaId: deNoticia }), "rascunho")).rejects.toMatchObject({ campo: "categoria" });
  });

  it("o logo é imagem de até 2 MB", async () => {
    const quem = await adm();
    const grande = await novoLogo(quem.id, { bytes: DOIS_MB + 1 });
    await expect(salvar(await campos(quem.id, { logoMidiaId: grande }), "rascunho")).rejects.toMatchObject({
      campo: "logo",
      message: "O logo pode ter até 2 MB. Escolha um arquivo menor.",
    });
    const noLimite = await novoLogo(quem.id, { bytes: DOIS_MB });
    await expect(salvar(await campos(quem.id, { logoMidiaId: noLimite }), "rascunho")).resolves.toMatchObject({ situacao: "rascunho" });

    const pdf = await novoLogo(quem.id, { tipo: "pdf", mime: "application/pdf" });
    await expect(salvar(await campos(quem.id, { logoMidiaId: pdf }), "rascunho")).rejects.toMatchObject({ campo: "logo" });
    // O PDF de documento que ainda não foi ao ar também (E96).
    const escondido = await novoLogo(quem.id, { tipo: "pdf", mime: "application/pdf", pdfDeDocumento: true });
    await expect(salvar(await campos(quem.id, { logoMidiaId: escondido }), "rascunho")).rejects.toMatchObject({ campo: "logo" });

    // O texto alternativo no site é “Logo de <nome>”: o logo sem alt na Mídia também publica.
    const semAlt = await novoLogo(quem.id, { alt: null });
    await expect(salvar(await campos(quem.id, { logoMidiaId: semAlt }), "publicar")).resolves.toMatchObject({ situacao: "no_site" });
  });

  it("no site, “Salvar rascunho” não vale; editar salva na hora e registra o que mudou", async () => {
    const quem = await adm();
    const c = await campos(quem.id);
    const { id } = await salvar(c, "publicar");
    await expect(salvar(c, "rascunho", AGORA, id)).rejects.toBeInstanceOf(ErroParceiro);
    await salvar({ ...c, desconto: "25" }, "publicar", AGORA, id);
    expect((await linha(id)).descontoPct).toBe(25);
    const atividades = await atividadesDe(id);
    expect(atividades.at(-1)).toMatchObject({ acao: "parceiro.editar", detalhe: { desconto_pct: { de: 20, para: 25 } } });
  });
});

describe("agendado e vencido (CA-US28.2, CA-US28.3, RN57)", () => {
  it("com “Começa em” no dia 20, fica Agendado e entra no site sozinho no dia 20", async () => {
    const quem = await adm();
    const { id, situacao, pedidosParceiro } = await salvar(await campos(quem.id, { comecaEm: "2026-11-20", validoAte: "2026-12-31" }), "publicar");
    expect(situacao).toBe("agendado");
    expect((await linha(id)).estado).toBe("agendado");
    expect(pedidosParceiro).toEqual([
      { parceiroId: id, virada: "entrar", para: "2026-11-20T03:00:00.000Z" },
      { parceiroId: id, virada: "vencer", para: "2027-01-01T03:00:00.000Z" },
    ]);

    // O site segue o relógio: no dia 19 ainda não, à meia-noite do dia 20 já aparece, mesmo sem a tarefa.
    expect(await noSite(id, new Date("2026-11-20T02:59:59Z"))).toBe(false);
    expect(await noSite(id, new Date("2026-11-20T03:00:00Z"))).toBe(true);

    const entrar = pedidosParceiro[0]!;
    expect(await executarViradaDoParceiro(entrar, { agora: new Date("2026-11-20T03:00:07Z") })).toEqual({ tipo: "feita" });
    expect(await linha(id)).toMatchObject({ estado: "publicado", jaPublicado: true });
    expect((await atividadesDe(id)).at(-1)).toMatchObject({
      acao: "parceiro.entrar_no_site",
      atorTipo: "sistema",
      detalhe: { marcado_para: "2026-11-20T03:00:00.000Z", atraso_segundos: 7 },
    });
    // Rodar de novo não faz nada.
    expect(await executarViradaDoParceiro(entrar, { agora: new Date("2026-11-20T03:01:00Z") })).toEqual({ tipo: "ignorada" });
  });

  it("depois do “Válido até”, sai do site e vai para Arquivado quando a tarefa roda", async () => {
    const quem = await adm();
    const { id, pedidosParceiro } = await salvar(await campos(quem.id, { validoAte: "2026-11-30" }), "publicar");
    const vencimento = new Date("2026-12-01T03:00:00Z");
    expect(await noSite(id, new Date(vencimento.getTime() - 1))).toBe(true);
    expect(await noSite(id, vencimento)).toBe(false);

    expect(await executarViradaDoParceiro(pedidosParceiro[0]!, { agora: vencimento })).toEqual({ tipo: "feita" });
    expect(await linha(id)).toMatchObject({ estado: "arquivado", arquivadoEm: vencimento });
    expect((await atividadesDe(id)).at(-1)).toMatchObject({ acao: "parceiro.vencer", atorTipo: "sistema" });
  });

  it("pedido velho não faz nada: a data mudou depois", async () => {
    const quem = await adm();
    const c = await campos(quem.id, { comecaEm: "2026-11-20" });
    const { id, pedidosParceiro } = await salvar(c, "publicar");
    await salvar({ ...c, comecaEm: "2026-11-25" }, "publicar", AGORA, id);
    expect(await executarViradaDoParceiro(pedidosParceiro[0]!, { agora: new Date("2026-11-20T03:00:00Z") })).toEqual({ tipo: "ignorada" });
    expect((await linha(id)).estado).toBe("agendado");
  });

  it("a varredura diária acerta o que a tarefa no horário perdeu, e não repete", async () => {
    const quem = await adm();
    const entra = await salvar(await campos(quem.id, { comecaEm: "2026-11-18" }), "publicar");
    const vence = await salvar(await campos(quem.id, { validoAte: "2026-11-17" }), "publicar");
    const depois = new Date("2026-11-19T03:05:00Z");

    const primeira = await varrerParceiros({ agora: depois });
    expect(primeira.entraram).toBeGreaterThanOrEqual(1);
    expect(primeira.venceram).toBeGreaterThanOrEqual(1);
    expect((await linha(entra.id)).estado).toBe("publicado");
    expect((await linha(vence.id)).estado).toBe("arquivado");
    expect((await atividadesDe(vence.id)).at(-1)).toMatchObject({ acao: "parceiro.vencer", detalhe: { pela: "varredura" } });

    const antes = (await atividadesDe(entra.id)).length;
    await varrerParceiros({ agora: depois });
    expect((await atividadesDe(entra.id)).length).toBe(antes);
  });
});

describe("ações do menu (E07)", () => {
  it("arquivar tira do site; restaurar volta a rascunho; o que já foi ao site não se exclui", async () => {
    const quem = await adm();
    const { id } = await salvar(await campos(quem.id), "publicar");
    await arquivarParceiro({ id }, { quem, agora: AGORA });
    expect(await noSite(id, AGORA)).toBe(false);
    expect((await linha(id)).estado).toBe("arquivado");

    await restaurarParceiro({ id }, { quem, agora: AGORA });
    expect((await linha(id)).estado).toBe("rascunho");
    await expect(excluirParceiro({ id }, { quem })).rejects.toBeInstanceOf(ErroParceiro);
    expect((await atividadesDe(id)).map((a) => a.acao)).toEqual(["parceiro.criar", "parceiro.publicar", "parceiro.arquivar", "parceiro.restaurar"]);
  });

  it("o rascunho que nunca foi ao site pode ser excluído, e solta o logo", async () => {
    const quem = await adm();
    const { id } = await salvar(await campos(quem.id), "rascunho");
    await excluirParceiro({ id }, { quem });
    expect(await banco().select().from(parceiro).where(eq(parceiro.id, id))).toEqual([]);
    expect(await banco().select().from(midiaUso).where(and(eq(midiaUso.donoTipo, "parceiro"), eq(midiaUso.donoId, id)))).toEqual([]);
    expect((await atividadesDe(id)).map((a) => a.acao)).toEqual(["parceiro.criar", "parceiro.excluir"]);
  });

  it("o agendado arquivado antes de ir ao site, restaurado, ainda pode ser excluído (E07)", async () => {
    const quem = await adm();
    const { id } = await salvar(await campos(quem.id, { comecaEm: "2026-11-25" }), "publicar");
    await arquivarParceiro({ id }, { quem, agora: AGORA });
    await restaurarParceiro({ id }, { quem, agora: AGORA });
    expect(await linha(id)).toMatchObject({ estado: "rascunho", jaPublicado: false });
    await excluirParceiro({ id }, { quem });
    expect(await banco().select().from(parceiro).where(eq(parceiro.id, id))).toEqual([]);
  });

  it("o vencido pelo relógio não se arquiva à mão: quem arquiva é a T06, com a data do vencimento", async () => {
    const quem = await adm();
    const { id } = await salvar(await campos(quem.id, { validoAte: "2026-11-30" }), "publicar");
    const depois = new Date("2026-12-02T12:00:00Z");
    await expect(arquivarParceiro({ id }, { quem, agora: depois })).rejects.toBeInstanceOf(ErroParceiro);
    expect(await linha(id)).toMatchObject({ estado: "publicado", arquivadoEm: null });
    expect((await atividadesDe(id)).map((a) => a.acao)).not.toContain("parceiro.arquivar");
  });

  it("o arquivado não se edita: restaure antes", async () => {
    const quem = await adm();
    const c = await campos(quem.id);
    const { id } = await salvar(c, "publicar");
    await arquivarParceiro({ id }, { quem, agora: AGORA });
    await expect(salvar(c, "publicar", AGORA, id)).rejects.toMatchObject({ message: expect.stringContaining("arquivado") });
  });
});

describe("alerta P5", () => {
  it("lista as parcerias no site que vencem em até 30 dias, da mais próxima para a mais distante", async () => {
    const quem = await adm();
    const longe = await salvar(await campos(quem.id, { validoAte: "2026-12-15" }), "publicar");
    const perto = await salvar(await campos(quem.id, { validoAte: "2026-12-03" }), "publicar");
    const fora = await salvar(await campos(quem.id, { validoAte: "2026-12-16" }), "publicar");
    const rascunho = await salvar(await campos(quem.id, { validoAte: "2026-12-01" }), "rascunho");

    const ids = (await parceriasVencendo({ quem, agora: AGORA })).map((p) => p.id);
    expect(ids.indexOf(perto.id)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(perto.id)).toBeLessThan(ids.indexOf(longe.id));
    expect(ids).not.toContain(fora.id);
    expect(ids).not.toContain(rascunho.id);
    expect((await parceriasVencendo({ quem, agora: AGORA })).find((p) => p.id === perto.id)?.dias).toBe(18);
  });
});

describe("página Benefícios (CA-US07.1, E64)", () => {
  it("mostra só os parceiros no site agora, com o filtro de categoria pelo slug", async () => {
    const quem = await adm();
    const nomeDaCategoria = `Ótica Site ${randomUUID().slice(0, 6)}`;
    const [cat] = await banco().insert(categoria).values({ nome: nomeDaCategoria, cor: "azul", ordem: 71, escopos: ["beneficios"] }).returning({ id: categoria.id });
    criados.categorias.push(cat!.id);
    const noSite = await salvar(await campos(quem.id, { categoriaId: cat!.id, enderecoOuSite: "https://exemplo.com.br" }), "publicar");
    const agendado = await salvar(await campos(quem.id, { categoriaId: cat!.id, comecaEm: "2026-11-20" }), "publicar");
    const rascunho = await salvar(await campos(quem.id, { categoriaId: cat!.id }), "rascunho");

    const slug = slugDaCategoria(nomeDaCategoria);
    const { itens, categorias } = await parceirosDoSite(slug, AGORA);
    expect(itens.map((p) => p.id)).toEqual([noSite.id]);
    expect(itens[0]).toMatchObject({ desconto: "20% de desconto", publico: "Associado e dependentes", site: "https://exemplo.com.br/" });
    expect(itens[0]?.logo?.url).toMatch(/^https?:\/\//);
    expect(categorias.find((c) => c.slug === slug)?.total).toBe(1);

    // No dia 20, o agendado aparece sozinho, sem a tarefa.
    const dia20 = await parceirosDoSite(slug, new Date("2026-11-20T03:00:00Z"));
    expect(dia20.itens.map((p) => p.id).sort()).toEqual([noSite.id, agendado.id].sort());
    expect(dia20.itens.map((p) => p.id)).not.toContain(rascunho.id);

    // Categoria que não existe: lista vazia.
    expect((await parceirosDoSite("nao-existe", AGORA)).itens).toEqual([]);

    // A data de validade não vai ao site (E64): só o painel e a T06 usam.
    expect(itens[0]).not.toHaveProperty("validoAte");

    // Por ids (a Chamada da Home): só os que estão no site.
    const porIds = await parceirosNoSite([noSite.id, agendado.id, rascunho.id], AGORA);
    expect([...porIds]).toEqual([noSite.id]);
  });

  it("desconto não divulgado: publica sem percentual e o site mostra “Desconto exclusivo” (E64)", async () => {
    const quem = await adm();
    const { id } = await salvar(await campos(quem.id, { desconto: "", descontoNaoDivulgado: true }), "publicar");
    expect(await linha(id)).toMatchObject({ estado: "publicado", descontoPct: null, descontoNaoDivulgado: true });

    const { itens } = await parceirosDoSite(null, AGORA);
    expect(itens.find((p) => p.id === id)).toMatchObject({ desconto: "Desconto exclusivo" });

    // Desligar a opção sem informar o percentual não publica.
    await expect(salvar({ ...(await campos(quem.id)), desconto: "", descontoNaoDivulgado: false }, "publicar", AGORA, id)).rejects.toMatchObject({
      campo: "desconto",
    });
  });
});
