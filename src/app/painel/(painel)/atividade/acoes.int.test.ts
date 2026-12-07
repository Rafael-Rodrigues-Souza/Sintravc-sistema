import { describe, expect, it, vi } from "vitest";

import { sessaoDaEquipe } from "@/lib/acesso/sessao-da-equipe";
import { banco } from "@/lib/db";
import { atividade } from "@/lib/db/schema";
import { naBahia } from "@/testes/datas";
import { pessoaDaEquipe } from "@/testes/equipe";

import { acaoVerMais } from "./acoes";

// A sessão vem da pessoa de teste; o resto (consulta, escopo, banco) é o de verdade.
vi.mock("@/lib/acesso/sessao-da-equipe", () => ({ sessaoDaEquipe: vi.fn() }));

const gravar = async (quando: Date) =>
  (
    await banco()
      .insert(atividade)
      .values({ quando, atorTipo: "sistema", acao: "midia.enviar", area: "midia", alvoTipo: "midia", alvoId: crypto.randomUUID(), alvoRotulo: "foto.jpg" })
      .returning({ id: atividade.id })
  )[0]!.id;

describe("Ver mais da Atividade (E73)", async () => {
  const adm = await pessoaDaEquipe("ADM");
  vi.mocked(sessaoDaEquipe).mockResolvedValue({ quem: adm } as Awaited<ReturnType<typeof sessaoDaEquipe>>);
  // Uma semana de 2040, em ordem cronológica (o id uuidv7 desempata o mesmo instante).
  const a = await gravar(naBahia("2040-03-01", "08:00"));
  const b = await gravar(naBahia("2040-03-02", "08:00"));
  const c = await gravar(naBahia("2040-03-03", "08:00"));
  const semana = { tipo: "personalizado" as const, de: "2040-03-01", ate: "2040-03-07" };

  it("usa o período que a tela mostrou, e não o “hoje” do servidor (a tela aberta antes da meia-noite continua)", async () => {
    // O endereço não tem período (o padrão não vai para o endereço): o período vem junto com o pedido.
    const r = await acaoVerMais({}, semana, c);
    expect(r).toMatchObject({ tipo: "ok" });
    expect(r.tipo === "ok" && r.registros.map((x) => x.id)).toEqual([b, a]);
  });

  it("recusa período com mais de 366 dias ou fora de ordem", async () => {
    expect(await acaoVerMais({}, { tipo: "personalizado", de: "2040-01-01", ate: "2041-06-01" }, c)).toMatchObject({ tipo: "erro" });
    expect(await acaoVerMais({}, { tipo: "personalizado", de: "2040-03-07", ate: "2040-03-01" }, c)).toMatchObject({ tipo: "erro" });
    expect(await acaoVerMais({}, { tipo: "ano", de: "2040-01-01", ate: "2040-12-31" }, c)).toMatchObject({ tipo: "ok" });
  });
});
