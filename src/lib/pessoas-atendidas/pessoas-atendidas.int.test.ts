import { eq, inArray, or } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { atividade, pessoaAtendida } from "@/lib/db/schema";
import { SemPermissao, type Perfil } from "@/lib/permissoes";
import { pessoaDaEquipe } from "@/testes/equipe";

import { buscarPessoas, salvarPessoa } from "./pessoas";
import { ErroPessoaAtendida, type CamposPessoa } from "./regras";

const criados: string[] = [];

/** As linhas da Atividade de um alvo, na ordem em que foram gravadas (id é uuidv7). */
const atividadesDe = (id: string) => banco().select().from(atividade).where(eq(atividade.alvoId, id)).orderBy(atividade.id);

afterAll(async () => {
  // Dependentes primeiro (o titular_id é restrict). A Atividade é só inserção e fica.
  if (criados.length) {
    await banco().delete(pessoaAtendida).where(inArray(pessoaAtendida.titularId, criados));
    await banco().delete(pessoaAtendida).where(or(inArray(pessoaAtendida.id, criados)));
  }
});

const marca = () => crypto.randomUUID().slice(0, 6);

const titular = (mais: Partial<CamposPessoa> = {}): CamposPessoa => ({
  nome: `Gilson Andrade ${marca()}`,
  celular: "(77) 98888-1234",
  empresa: "Viação Vitória",
  matricula: "",
  titularId: null,
  parentesco: "",
  ...mais,
});

async function criar(perfil: Perfil, campos: CamposPessoa) {
  const quem = await pessoaDaEquipe(perfil);
  const { id } = await salvarPessoa({ campos }, { quem });
  criados.push(id);
  return { id, quem };
}

describe("cadastrar pessoa atendida (E67)", () => {
  it.each<Perfil>(["ADM", "ADM_ATD", "ATD"])("%s cadastra o titular; celular só com dígitos e a Atividade na mesma transação", async (perfil) => {
    const c = titular({ matricula: `M${marca()}` });
    const { id, quem } = await criar(perfil, c);

    const [linha] = await banco().select().from(pessoaAtendida).where(eq(pessoaAtendida.id, id));
    expect(linha).toMatchObject({ nome: c.nome, celular: "77988881234", empresa: "Viação Vitória", matricula: c.matricula, titularId: null, criadoPor: quem.id });
    expect(linha!.nomeBusca).toBe(c.nome.toLowerCase());

    const atividades = await atividadesDe(id);
    expect(atividades).toHaveLength(1);
    expect(atividades[0]).toMatchObject({ acao: "pessoa_atendida.criar", area: "agenda", atorTipo: "pessoa", atorId: quem.id, alvoRotulo: c.nome });
  });

  it.each<Perfil>(["COM", "ADM_COM"])("%s não cadastra", async (perfil) => {
    const quem = await pessoaDaEquipe(perfil);
    await expect(salvarPessoa({ campos: titular() }, { quem })).rejects.toBeInstanceOf(SemPermissao);
  });

  it("titular sem celular ou sem empresa é recusado, com o campo", async () => {
    const quem = await pessoaDaEquipe("ATD");
    await expect(salvarPessoa({ campos: titular({ celular: "" }) }, { quem })).rejects.toMatchObject({ campo: "celular" });
    await expect(salvarPessoa({ campos: titular({ celular: "1234" }) }, { quem })).rejects.toMatchObject({ campo: "celular" });
    await expect(salvarPessoa({ campos: titular({ empresa: " " }) }, { quem })).rejects.toMatchObject({ campo: "empresa" });
  });

  it("matrícula repetida entre titulares é recusada", async () => {
    const matricula = `M${marca()}`;
    await criar("ATD", titular({ matricula }));
    const quem = await pessoaDaEquipe("ATD");
    await expect(salvarPessoa({ campos: titular({ matricula }) }, { quem })).rejects.toMatchObject({
      name: "ErroPessoaAtendida",
      campo: "matricula",
    });
  });

  it("dependente fica ligado ao titular, com parentesco; dependente de dependente é recusado", async () => {
    const { id: titularId } = await criar("ATD", titular());
    const { id: depId } = await criar("ATD", titular({ nome: `Lucas ${marca()}`, celular: "", empresa: "", titularId, parentesco: "Filho" }));
    const [dep] = await banco().select().from(pessoaAtendida).where(eq(pessoaAtendida.id, depId));
    expect(dep).toMatchObject({ titularId, parentesco: "Filho", celular: null, empresa: null });
    const [criacao] = await atividadesDe(depId);
    expect(criacao!.detalhe).toEqual({ dependente_de: titularId, parentesco: "Filho" });

    const quem = await pessoaDaEquipe("ATD");
    await expect(salvarPessoa({ campos: titular({ titularId: depId, parentesco: "Neto" }) }, { quem })).rejects.toBeInstanceOf(ErroPessoaAtendida);
    await expect(salvarPessoa({ campos: titular({ titularId, parentesco: "" }) }, { quem })).rejects.toMatchObject({ campo: "parentesco" });
  });
});

describe("editar pessoa atendida (E67)", () => {
  it("grava só o que mudou e a Atividade tem o de/para de cada campo", async () => {
    const c = titular();
    const { id } = await criar("ADM_ATD", c);
    const outra = await pessoaDaEquipe("ATD");

    await salvarPessoa({ id, campos: { ...c, celular: "77 3421-0000", empresa: "Rota Sul" } }, { quem: outra });

    const [linha] = await banco().select().from(pessoaAtendida).where(eq(pessoaAtendida.id, id));
    expect(linha).toMatchObject({ celular: "7734210000", empresa: "Rota Sul", atualizadoPor: outra.id });
    const atividades = await atividadesDe(id);
    expect(atividades.map((a) => a.acao)).toEqual(["pessoa_atendida.criar", "pessoa_atendida.editar"]);
    expect(atividades[1]).toMatchObject({ atorId: outra.id });
    expect(atividades[1]!.detalhe).toEqual({
      celular: { de: "77988881234", para: "7734210000" },
      empresa: { de: "Viação Vitória", para: "Rota Sul" },
    });
  });

  it("dependente editado sem o titular no pedido continua dependente: celular segue opcional", async () => {
    const { id: titularId } = await criar("ATD", titular());
    const dep = titular({ nome: `Lucas ${marca()}`, celular: "", empresa: "", titularId, parentesco: "Filho" });
    const { id: depId } = await criar("ATD", dep);
    const quem = await pessoaDaEquipe("ATD");

    // A tela de edição não manda o titular: o tipo vem do que está gravado.
    await salvarPessoa({ id: depId, campos: { ...dep, titularId: null, parentesco: "Enteado" } }, { quem });

    const [linha] = await banco().select().from(pessoaAtendida).where(eq(pessoaAtendida.id, depId));
    expect(linha).toMatchObject({ titularId, parentesco: "Enteado", celular: null });
  });

  it("salvar sem mudança não grava Atividade", async () => {
    const c = titular();
    const { id, quem } = await criar("ATD", c);
    await salvarPessoa({ id, campos: c }, { quem });
    expect((await atividadesDe(id)).map((a) => a.acao)).toEqual(["pessoa_atendida.criar"]);
  });

  it("COM não edita", async () => {
    const c = titular();
    const { id } = await criar("ATD", c);
    const com = await pessoaDaEquipe("COM");
    await expect(salvarPessoa({ id, campos: { ...c, empresa: "Outra" } }, { quem: com })).rejects.toBeInstanceOf(SemPermissao);
  });
});

describe("buscar pessoa atendida (E67)", () => {
  it("acha por nome sem acento, por celular com ou sem máscara e por matrícula; traz os dependentes", async () => {
    const m = marca();
    const celular = `7799${Math.floor(1_000_000 + Math.random() * 8_999_999)}`;
    const comMascara = `(${celular.slice(0, 2)}) ${celular.slice(2, 7)}-${celular.slice(7)}`;
    const { id: titularId } = await criar("ATD", titular({ nome: `José Conceição ${m}`, celular: comMascara, matricula: `MAT${m}` }));
    await criar("ATD", titular({ nome: `Marta Conceição ${m}`, celular: "", empresa: "", titularId, parentesco: "Esposa" }));
    const atd = await pessoaDaEquipe("ATD");

    for (const termo of [`jose conceicao ${m}`, `JOSÉ ${m}`, celular, comMascara, celular.slice(-8), `MAT${m}`, `mat${m}`]) {
      const achados = await buscarPessoas(termo, { quem: atd });
      expect(achados.map((p) => p.id), termo).toContain(titularId);
      const achado = achados.find((p) => p.id === titularId)!;
      expect(achado.dependentes.map((d) => d.parentesco)).toEqual(["Esposa"]);
    }
  });

  it("buscar pelo nome do dependente traz o titular com ele", async () => {
    const m = marca();
    const { id: titularId } = await criar("ATD", titular({ nome: `Carlos ${m}` }));
    await criar("ATD", titular({ nome: `Beatriz Dependente ${m}`, celular: "", empresa: "", titularId, parentesco: "Filha" }));
    const achados = await buscarPessoas(`beatriz dependente ${m}`, { quem: await pessoaDaEquipe("ADM_ATD") });
    expect(achados.map((p) => p.id)).toEqual([titularId]);
  });

  it("caracteres de LIKE no termo não viram coringa", async () => {
    const achados = await buscarPessoas("%_%", { quem: await pessoaDaEquipe("ATD") });
    expect(achados).toEqual([]);
  });

  it("COM não busca", async () => {
    await expect(buscarPessoas("José", { quem: await pessoaDaEquipe("COM") })).rejects.toBeInstanceOf(SemPermissao);
  });
});
