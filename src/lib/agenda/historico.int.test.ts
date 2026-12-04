import { afterAll, describe, expect, it } from "vitest";

import { SemPermissao } from "@/lib/permissoes";
import { apagarCriados, existente, membro, novaPessoa, novosCriados, novoServico } from "@/testes/agenda";
import { naBahia } from "@/testes/datas";
import { pessoaDaEquipe } from "@/testes/equipe";

import { agendar } from "./agendar";
import { cancelarAgendamento } from "./cancelar";
import { atendimentosDaPessoa, detalheDoAtendimento } from "./historico";
import { marcarPendentes } from "./pendentes";
import { registrarPresenca } from "./presenca";
import { remarcarAgendamento } from "./remarcar";

const criados = novosCriados();
afterAll(() => apagarCriados(criados));
const agora = () => naBahia("2030-03-04", "07:00");

describe("histórico do atendimento (E68)", () => {
  it("CA da #83: criado por uma pessoa, remarcado por outra e cancelado por uma terceira mostra as três, com nome, data, hora e motivo", async () => {
    const ana = await pessoaDaEquipe("ATD", "Ana Lima");
    const bruno = await pessoaDaEquipe("ADM_ATD", "Bruno Reis");
    const carla = await pessoaDaEquipe("ADM", "Carla Dias");
    criados.equipe.push(ana.id, bruno.id, carla.id);
    const s = await novoServico(criados, { responsaveis: [ana.id], dias: [1, 2, 3, 4, 5] });
    const pessoa = await novaPessoa(criados);

    const { id } = await agendar(
      { servicoId: s.id, pessoaAtendidaId: pessoa.id, inicio: naBahia("2030-03-05", "09:00").toISOString(), origem: "telefone" },
      { quem: ana, agora },
    );
    await remarcarAgendamento({ id, inicio: naBahia("2030-03-06", "10:00").toISOString(), motivo: "Pessoa pediu outro dia", mensagem: "" }, { quem: bruno, agora });
    await cancelarAgendamento({ id, motivo: "Profissional doente", mensagem: "" }, { quem: carla, agora });

    const detalhe = await detalheDoAtendimento(id, { quem: ana, agora });
    expect(detalhe!.historico.map(({ quem, titulo, linha, motivo }) => ({ quem, titulo, linha, motivo }))).toEqual([
      { quem: "Ana Lima", titulo: "Agendado", linha: "Pelo telefone", motivo: null },
      { quem: "Bruno Reis", titulo: "Remarcado", linha: "De Ter, 05/03 às 09h00 para Qua, 06/03 às 10h00", motivo: "Pessoa pediu outro dia" },
      { quem: "Carla Dias", titulo: "Cancelado", linha: null, motivo: "Profissional doente" },
    ]);
    expect(detalhe!.historico.every((h) => !Number.isNaN(Date.parse(h.quando)))).toBe(true);
    expect(detalhe).toMatchObject({ estado: "cancelado", cancelamento: { tipo: "equipe", motivo: "Profissional doente" }, pode: { cancelar: false, remarcar: false } });
  });

  it("pendente (sistema) e presença aparecem; Atendido · Faltou só a partir do horário", async () => {
    const atd = await membro(criados, "ATD");
    const s = await novoServico(criados, { responsaveis: [atd.id] });
    const pessoa = await novaPessoa(criados);
    const id = await existente(s.id, pessoa.id, naBahia("2030-03-11", "09:00"), "confirmado", atd.id);

    const antes = await detalheDoAtendimento(id, { quem: atd, agora: () => naBahia("2030-03-11", "08:00") });
    expect(antes!.pode).toMatchObject({ presenca: false, presencaMaisTarde: true, cancelar: true, remarcar: true });
    expect((await detalheDoAtendimento(id, { quem: atd, agora: () => naBahia("2030-03-11", "09:00") }))!.pode.presenca).toBe(true);

    await marcarPendentes({ agora: naBahia("2030-03-11", "23:59") });
    await registrarPresenca({ id, resultado: "concluido" }, { quem: atd, agora: () => naBahia("2030-03-12", "08:00") });
    const depois = await detalheDoAtendimento(id, { quem: atd, agora: () => naBahia("2030-03-12", "08:00") });
    expect(depois!.historico.map((h) => [h.quem, h.titulo])).toEqual([
      ["Sistema", "Ficou pendente de registro"],
      [expect.any(String), "Presença registrada: Atendido"],
    ]);
    expect(depois!.pode).toMatchObject({ presenca: false, corrigir: true, cancelar: false });
  });

  it("o ATD de outro serviço não abre; os outros atendimentos da pessoa respeitam o filtro E11", async () => {
    const ana = await membro(criados, "ATD");
    const meu = await novoServico(criados, { responsaveis: [ana.id] });
    const deOutro = await novoServico(criados);
    const pessoa = await novaPessoa(criados);
    const a = await existente(meu.id, pessoa.id, naBahia("2030-03-11", "09:00"));
    const b = await existente(meu.id, pessoa.id, naBahia("2030-03-18", "09:00"));
    const c = await existente(deOutro.id, pessoa.id, naBahia("2030-03-25", "09:00"));

    await expect(detalheDoAtendimento(c, { quem: ana, agora })).rejects.toBeInstanceOf(SemPermissao);
    expect((await detalheDoAtendimento(a, { quem: ana, agora }))!.outros.map((o) => o.id)).toEqual([b]);
    expect((await atendimentosDaPessoa(pessoa.id, { quem: ana })).map((o) => o.id)).toEqual([b, a]);

    const admAtd = await membro(criados, "ADM_ATD");
    expect((await detalheDoAtendimento(a, { quem: admAtd, agora }))!.outros.map((o) => o.id)).toEqual([c, b]);
    expect((await atendimentosDaPessoa(pessoa.id, { quem: admAtd })).map((o) => o.id)).toEqual([c, b, a]);
    await expect(atendimentosDaPessoa(pessoa.id, { quem: await membro(criados, "COM") })).rejects.toBeInstanceOf(SemPermissao);
    expect(await detalheDoAtendimento(crypto.randomUUID(), { quem: admAtd, agora })).toBeNull();
  });

  it("dependente: mostra o titular e o contato do titular quando não tem celular", async () => {
    const adm = await membro(criados, "ADM");
    const s = await novoServico(criados);
    const titular = await novaPessoa(criados);
    const filho = await novaPessoa(criados, { celular: null, titularId: titular.id });
    const id = await existente(s.id, filho.id, naBahia("2030-03-11", "09:00"));
    const d = await detalheDoAtendimento(id, { quem: adm, agora });
    expect(d).toMatchObject({ pessoa: { nome: filho.nome, titular: titular.nome, parentesco: "Filho" }, contato: { celular: "77988881234", doTitular: true } });
  });
});
