import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { notificacaoEquipe } from "@/lib/db/schema";
import { pessoaDaEquipe } from "@/testes/equipe";

import { contarNaoLidas, listarNotificacoes, marcarLida, marcarTodasLidas } from ".";

const pessoas: string[] = [];
afterAll(() => banco().delete(notificacaoEquipe).where(inArray(notificacaoEquipe.pessoaId, pessoas)));

async function comAvisos(perfil: "ATD" | "COM", n: number) {
  const quem = await pessoaDaEquipe(perfil);
  pessoas.push(quem.id);
  const ids = await banco()
    .insert(notificacaoEquipe)
    .values(Array.from({ length: n }, (_, i) => ({ pessoaId: quem.id, tipo: "visao_geral.vigencia" as const, texto: `Aviso ${i + 1}`, link: "/painel/conteudos" })))
    .returning({ id: notificacaoEquipe.id });
  return { quem, ids: ids.map((l) => l.id) };
}

describe("Notificações do painel (RN59, E74)", () => {
  it("cada pessoa lista e conta só as próprias, da mais nova para a mais antiga", async () => {
    const ana = await comAvisos("ATD", 2);
    await comAvisos("COM", 3);

    const lista = await listarNotificacoes(ana.quem);
    expect(lista.map((n) => n.texto)).toEqual(["Aviso 2", "Aviso 1"]);
    expect(lista.every((n) => !n.lida)).toBe(true);
    expect(await contarNaoLidas(ana.quem)).toBe(2);
  });

  it("marcar a notificação de outra pessoa não muda nada; marcar a própria e todas funciona", async () => {
    const ana = await comAvisos("ATD", 2);
    const bia = await comAvisos("COM", 1);

    await marcarLida(ana.quem, bia.ids[0]!);
    const [daBia] = await banco().select().from(notificacaoEquipe).where(eq(notificacaoEquipe.id, bia.ids[0]!));
    expect(daBia!.lidaEm).toBeNull();

    await marcarLida(ana.quem, ana.ids[0]!);
    expect(await contarNaoLidas(ana.quem)).toBe(1);
    await marcarTodasLidas(ana.quem);
    expect(await contarNaoLidas(ana.quem)).toBe(0);
    expect(await contarNaoLidas(bia.quem)).toBe(1);
  });
});
