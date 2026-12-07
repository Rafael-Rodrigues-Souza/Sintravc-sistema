import { randomUUID } from "node:crypto";

import { inArray } from "drizzle-orm";

import { banco } from "@/lib/db";
import { conteudo, conteudoVersao, midia, parceiro } from "@/lib/db/schema";
import type { QuemDaEquipe } from "@/lib/permissoes";

/** O que os testes da Visão geral gravam direto no banco, para apagar no fim. */
export function criadosDaVisaoGeral() {
  const ids = { conteudos: [] as string[], midias: [] as string[], parceiros: [] as string[] };
  return {
    ids,
    async apagar() {
      if (ids.conteudos.length) await banco().delete(conteudo).where(inArray(conteudo.id, ids.conteudos));
      if (ids.parceiros.length) await banco().delete(parceiro).where(inArray(parceiro.id, ids.parceiros));
      if (ids.midias.length) await banco().delete(midia).where(inArray(midia.id, ids.midias));
    },
  };
}

type Criados = ReturnType<typeof criadosDaVisaoGeral>;

/** Um conteúdo gravado direto (sem passar pelo editor), para montar as situações de cada tarefa. */
export async function conteudoGravado(
  criados: Criados,
  autor: QuemDaEquipe,
  campos: Partial<typeof conteudo.$inferInsert> & { tipo: (typeof conteudo.$inferInsert)["tipo"] },
) {
  const [linha] = await banco()
    .insert(conteudo)
    .values({ titulo: `Teste ${randomUUID().slice(0, 8)}`, autorId: autor.id, atualizadoPor: autor.id, ...campos })
    .returning({ id: conteudo.id, titulo: conteudo.titulo, atualizadoEm: conteudo.atualizadoEm });
  criados.ids.conteudos.push(linha!.id);
  return linha!;
}

/** Edital ou acordo publicado, com a vigência na versão no ar (o retrato da ConteudoVersao). */
export async function documentoNoAr(
  criados: Criados,
  autor: QuemDaEquipe,
  tipo: "edital" | "acordo",
  vigencia: { fim: string; temVigencia?: boolean },
) {
  const c = await conteudoGravado(criados, autor, { tipo, estado: "publicado", versao: 1, jaPublicado: true, publicadoEm: new Date("2030-01-01T12:00:00Z") });
  await banco()
    .insert(conteudoVersao)
    .values({
      conteudoId: c.id,
      versao: 1,
      criadoPor: autor.id,
      snapshot: { formato: 1, tipo, dados: { titulo: c.titulo, temVigencia: vigencia.temVigencia ?? true, vigenciaInicio: "2030-01-01", vigenciaFim: vigencia.fim } },
    });
  return c;
}

export async function imagemGravada(criados: Criados, autor: QuemDaEquipe, alt: string | null = null) {
  const [m] = await banco()
    .insert(midia)
    .values({ chaveR2: `teste/${randomUUID()}.png`, nomeArquivo: "foto.png", tipo: "imagem", mime: "image/png", bytes: 1000, alt, enviadoPor: autor.id })
    .returning({ id: midia.id });
  criados.ids.midias.push(m!.id);
  return m!.id;
}

/** Parceiro no site que vence (exclusivo) em `venceEm`. */
export async function parceiroNoSite(criados: Criados, autor: QuemDaEquipe, venceEm: Date) {
  const logoMidiaId = await imagemGravada(criados, autor, "Logo do parceiro");
  const [p] = await banco()
    .insert(parceiro)
    .values({
      nome: `Parceiro ${randomUUID().slice(0, 6)}`,
      estado: "publicado",
      jaPublicado: true,
      logoMidiaId,
      descontoNaoDivulgado: true,
      venceEm,
      criadoPor: autor.id,
      atualizadoPor: autor.id,
    })
    .returning({ id: parceiro.id, nome: parceiro.nome });
  criados.ids.parceiros.push(p!.id);
  return p!;
}
