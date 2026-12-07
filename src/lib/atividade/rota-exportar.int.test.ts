import { and, asc, eq, sql } from "drizzle-orm";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { atividade } from "@/lib/db/schema";
import { naBahia } from "@/testes/datas";
import { sessaoDe } from "@/testes/sessao";

import { tratarExportacaoDaAtividade } from "./rota-exportar";

// Maio de 2041: ninguém mais grava nesse ano.
const MAIO = { tipo: "personalizado", de: "2041-05-01", ate: "2041-05-31" } as const;

const pedido = (corpo: unknown, cookie?: string) =>
  new Request("http://localhost:3000/painel/atividade/exportar", {
    method: "POST",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(corpo),
  });

const exportacoesDeMaio = () =>
  banco()
    .select()
    .from(atividade)
    .where(and(eq(atividade.acao, "atividade.exportar"), sql`${atividade.detalhe}->>'de' = ${MAIO.de}`))
    .orderBy(asc(atividade.id));

async function gravar(area: string, rotulo: string, dia: string) {
  await banco()
    .insert(atividade)
    .values({ atorTipo: "sistema", acao: "midia.enviar", area, alvoTipo: "midia", alvoId: rotulo, alvoRotulo: rotulo, quando: naBahia(dia, "10:00") });
}

describe("Exportar a Atividade (E73, P7)", () => {
  it("o ADM Comunicação recebe 403 e nada vai para a Atividade; sem sessão, 401", async () => {
    const cookie = await sessaoDe("ADM_COM");
    const resposta = await tratarExportacaoDaAtividade(pedido({ busca: {}, periodo: MAIO }, cookie));
    expect(resposta.status).toBe(403);
    expect(await exportacoesDeMaio()).toHaveLength(0);

    expect((await tratarExportacaoDaAtividade(pedido({ busca: {}, periodo: MAIO }))).status).toBe(401);
  });

  it("período acima de 366 dias: 400", async () => {
    const cookie = await sessaoDe("ADM");
    const resposta = await tratarExportacaoDaAtividade(pedido({ busca: {}, periodo: { tipo: "personalizado", de: "2041-01-01", ate: "2042-06-01" } }, cookie));
    expect(resposta.status).toBe(400);
  });

  it("o ADM baixa a planilha com os filtros da tela; a Atividade guarda os filtros e quantas linhas foram", async () => {
    await gravar("midia", "foto-maio-1.jpg", "2041-05-02");
    await gravar("midia", "foto-maio-2.jpg", "2041-05-20");
    await gravar("equipe", "fora-do-filtro", "2041-05-03");
    await gravar("midia", "fora-do-periodo.jpg", "2041-06-01");

    const cookie = await sessaoDe("ADM");
    const resposta = await tratarExportacaoDaAtividade(pedido({ busca: { area: "midia", pessoa: "sistema" }, periodo: MAIO }, cookie));

    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("content-disposition")).toContain("atividade-2041-05-01-a-2041-05-31.xlsx");
    const arquivos = unzipSync(new Uint8Array(await resposta.arrayBuffer()));
    const planilha = Object.entries(arquivos)
      .filter(([nome]) => nome.startsWith("xl/worksheets/"))
      .map(([, bytes]) => strFromU8(bytes))
      .join("\n");
    expect(planilha).toContain("foto-maio-1.jpg");
    expect(planilha).toContain("foto-maio-2.jpg");
    expect(planilha).not.toContain("fora-do-filtro");
    expect(planilha).not.toContain("fora-do-periodo.jpg");

    const [registro] = await exportacoesDeMaio();
    expect(registro).toMatchObject({ area: "atividade", atorTipo: "pessoa" });
    expect(registro!.detalhe).toEqual({ de: MAIO.de, ate: MAIO.ate, filtros: { area: "midia", pessoa: "sistema" }, linhas: 2 });
  });
});
