import { afterAll, describe, expect, it } from "vitest";

import { SemPermissao } from "@/lib/permissoes";
import { naBahia } from "@/testes/datas";
import { erroDe } from "@/testes/erro-de";
import { pessoaDaEquipe } from "@/testes/equipe";
import { conteudoGravado, criadosDaVisaoGeral } from "@/testes/visao-geral";

import { contadoresPorEstado, editadosRecentes, proximasPublicacoes } from "./resumo";

const AGORA = naBahia("2033-03-10", "09:00");
const DIA = 24 * 60 * 60 * 1000;

const criados = criadosDaVisaoGeral();
afterAll(() => criados.apagar());

describe("Resumo da Visão geral (RF32, E74)", () => {
  it("contadores por estado somam os conteúdos novos, sem o arquivado", async () => {
    const com = await pessoaDaEquipe("COM");
    const antes = await contadoresPorEstado({ quem: com, agora: AGORA });
    await conteudoGravado(criados, com, { tipo: "noticia", estado: "publicado", jaPublicado: true, publicadoEm: new Date(AGORA.getTime() - DIA) });
    await conteudoGravado(criados, com, { tipo: "edital", estado: "agendado", agendadoPara: new Date(AGORA.getTime() + 2 * 60 * 60 * 1000) });
    await conteudoGravado(criados, com, { tipo: "noticia", atualizadoEm: new Date(AGORA.getTime() - 9 * DIA) });
    await conteudoGravado(criados, com, { tipo: "noticia", estado: "oculto", jaPublicado: true });
    await conteudoGravado(criados, com, { tipo: "noticia", estado: "arquivado" });

    const depois = await contadoresPorEstado({ quem: com, agora: AGORA });

    expect(depois.noAr - antes.noAr).toBe(1);
    expect(depois.publicadosEm7Dias - antes.publicadosEm7Dias).toBe(1);
    expect(depois.agendados - antes.agendados).toBe(1);
    expect(depois.rascunhos - antes.rascunhos).toBe(1);
    expect(depois.rascunhosParados - antes.rascunhosParados).toBe(1);
    expect(depois.ocultos - antes.ocultos).toBe(1);
    expect(depois.proximoAgendado!.getTime()).toBeLessThanOrEqual(AGORA.getTime() + 2 * 60 * 60 * 1000);
  });

  it("editados recentemente traz os 5 últimos mexidos; próximas publicações, os agendados do mais perto", async () => {
    const com = await pessoaDaEquipe("COM");
    const mexido = await conteudoGravado(criados, com, { tipo: "noticia", atualizadoEm: new Date("2099-01-01T12:00:00Z") });
    const arquivado = await conteudoGravado(criados, com, { tipo: "noticia", estado: "arquivado", atualizadoEm: new Date("2099-01-02T12:00:00Z") });
    const longe = await conteudoGravado(criados, com, { tipo: "noticia", estado: "agendado", agendadoPara: new Date("2098-05-02T12:00:00Z") });
    const perto = await conteudoGravado(criados, com, { tipo: "noticia", estado: "agendado", agendadoPara: new Date("2098-05-01T12:00:00Z") });

    const recentes = await editadosRecentes({ quem: com });
    const proximas = await proximasPublicacoes({ quem: com, agora: new Date("2098-04-30T12:00:00Z") });

    expect(recentes.length).toBeLessThanOrEqual(5);
    expect(recentes[0]!.id).toBe(mexido.id);
    expect(recentes.map((r) => r.id)).not.toContain(arquivado.id);
    expect(proximas.map((p) => p.id).slice(0, 2)).toEqual([perto.id, longe.id]);
  });

  it("ATD não vê o resumo", async () => {
    expect(await erroDe(contadoresPorEstado({ quem: await pessoaDaEquipe("ATD") }))).toBeInstanceOf(SemPermissao);
  });
});
