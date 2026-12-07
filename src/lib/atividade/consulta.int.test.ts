import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { atividade } from "@/lib/db/schema";
import { SemPermissao } from "@/lib/permissoes";
import { apagarCriados, existente, membro, novaPessoa, novosCriados, novoServico } from "@/testes/agenda";
import { naBahia } from "@/testes/datas";
import { pessoaDaEquipe } from "@/testes/equipe";

import { enderecoParaAbrir } from "./alvos";
import { lerRegistro, listarAtividade, opcoesDosFiltros } from "./consulta";

// Cada bloco usa um ano só dele: o banco de integração é um só para a rodada e a Atividade não se apaga (RN18).
const criados = novosCriados();
afterAll(() => apagarCriados(criados));

const doAno = (ano: number) => ({ periodo: { tipo: "ano" as const, de: `${ano}-01-01`, ate: `${ano}-12-31` } });

type Gravar = { quando: Date; area: string; acao?: string; atorId?: string | null; alvoTipo?: string; alvoId?: string; motivo?: string; detalhe?: Record<string, unknown> };

/** Grava direto, com o `quando` do teste. Chame em ordem cronológica: o id (uuidv7) desempata o mesmo instante. */
async function gravar(r: Gravar) {
  const [linha] = await banco()
    .insert(atividade)
    .values({
      quando: r.quando,
      atorTipo: r.atorId ? "pessoa" : "sistema",
      atorId: r.atorId ?? null,
      acao: r.acao ?? `${r.area}.testar`,
      area: r.area,
      alvoTipo: r.alvoTipo ?? "teste",
      alvoId: r.alvoId ?? crypto.randomUUID(),
      alvoRotulo: `Alvo de ${r.area}`,
      detalhe: r.detalhe ?? {},
      motivo: r.motivo ?? null,
    })
    .returning({ id: atividade.id });
  return linha!.id;
}

const AREAS_DO_ADM_COM = ["conteudos", "midia", "radio", "pagina_inicial", "comunicados", "beneficios", "configuracoes"];
const SO_DO_ADM = ["equipe", "acesso", "agenda", "servicos", "atividade", "visao_geral", "area_que_ainda_nao_existe"];

describe("escopo por perfil (E73)", async () => {
  const ANO = 2035;
  const ids = new Map<string, string>();
  for (const [i, area] of [...AREAS_DO_ADM_COM, ...SO_DO_ADM].entries()) {
    ids.set(area, await gravar({ quando: naBahia(`${ANO}-03-10`, `08:${String(i).padStart(2, "0")}`), area }));
  }

  it("o ADM Comunicação recebe só as áreas que vê no painel; equipe, acesso, agenda, serviços e área sem matriz ficam fora", async () => {
    const admCom = await pessoaDaEquipe("ADM_COM");
    const { registros } = await listarAtividade(admCom, doAno(ANO));
    expect(registros.map((r) => r.area).sort()).toEqual([...AREAS_DO_ADM_COM].sort());
  });

  it("o ADM geral recebe todas as áreas, inclusive a que não está na matriz", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const { registros } = await listarAtividade(adm, doAno(ANO));
    expect(registros.map((r) => r.area).sort()).toEqual([...AREAS_DO_ADM_COM, ...SO_DO_ADM].sort());
  });

  it("?area= de área não permitida devolve lista vazia, sem erro", async () => {
    const admCom = await pessoaDaEquipe("ADM_COM");
    for (const area of SO_DO_ADM) {
      expect((await listarAtividade(admCom, { ...doAno(ANO), area })).registros).toEqual([]);
    }
    expect((await listarAtividade(admCom, { ...doAno(ANO), area: "midia" })).registros.map((r) => r.area)).toEqual(["midia"]);
  });

  it("lerRegistro de área não permitida responde como inexistente", async () => {
    const admCom = await pessoaDaEquipe("ADM_COM");
    const adm = await pessoaDaEquipe("ADM");
    for (const area of SO_DO_ADM) expect(await lerRegistro(admCom, ids.get(area)!)).toBeNull();
    expect(await lerRegistro(admCom, ids.get("midia")!)).toMatchObject({ area: "midia" });
    expect(await lerRegistro(adm, ids.get("agenda")!)).toMatchObject({ area: "agenda" });
  });

  it("Comunicação, Atendimento e ADM Atendimento não leem a Atividade", async () => {
    for (const perfil of ["COM", "ATD", "ADM_ATD"] as const) {
      const quem = await pessoaDaEquipe(perfil);
      await expect(listarAtividade(quem, doAno(ANO))).rejects.toBeInstanceOf(SemPermissao);
      await expect(lerRegistro(quem, ids.get("midia")!)).rejects.toBeInstanceOf(SemPermissao);
    }
  });
});

describe("seletor Pessoa pelo escopo de quem consulta (E73)", async () => {
  const ANO = 2039;
  const atd = await pessoaDaEquipe("ATD");
  const admAtd = await pessoaDaEquipe("ADM_ATD");
  const com = await pessoaDaEquipe("COM");
  // Um registro do Atendimento numa área que o ADM Comunicação vê: ele continua fora do seletor e do filtro.
  const doAtd = await gravar({ quando: naBahia(`${ANO}-01-10`, "09:00"), area: "midia", atorId: atd.id });

  it("o ADM Comunicação vê no seletor só quem pode ver alguma das áreas dele: sem ATD nem ADM Atendimento", async () => {
    const admCom = await pessoaDaEquipe("ADM_COM");
    const ids = (await opcoesDosFiltros(admCom, {})).pessoas.map((p) => p.id);
    expect(ids).toContain(com.id);
    expect(ids).toContain(admCom.id);
    expect(ids).not.toContain(atd.id);
    expect(ids).not.toContain(admAtd.id);
  });

  it("o ADM geral vê todos no seletor", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const ids = (await opcoesDosFiltros(adm, {})).pessoas.map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining([atd.id, admAtd.id, com.id]));
  });

  it("?pessoa= de alguém fora do seletor devolve lista vazia, sem erro", async () => {
    const admCom = await pessoaDaEquipe("ADM_COM");
    const adm = await pessoaDaEquipe("ADM");
    expect((await listarAtividade(admCom, { ...doAno(ANO), pessoa: atd.id })).registros).toEqual([]);
    expect((await listarAtividade(admCom, { ...doAno(ANO), pessoa: "nao-e-uuid" })).registros).toEqual([]);
    expect((await listarAtividade(adm, { ...doAno(ANO), pessoa: atd.id })).registros.map((r) => r.id)).toEqual([doAtd]);
  });
});

describe("filtros de atendimento (E73)", async () => {
  const ANO = 2036;
  const atd = await membro(criados, "ATD");
  const servicoA = await novoServico(criados, { responsaveis: [atd.id] });
  const servicoB = await novoServico(criados);
  const pessoa = await novaPessoa(criados);
  const outra = await novaPessoa(criados);
  const agA = await existente(servicoA.id, pessoa.id, naBahia(`${ANO}-05-04`, "08:00"));
  const agB = await existente(servicoB.id, outra.id, naBahia(`${ANO}-05-04`, "09:00"));

  const doServicoA = await gravar({ quando: naBahia(`${ANO}-05-01`, "08:00"), area: "agenda", acao: "agendamento.criar", alvoTipo: "agendamento", alvoId: agA });
  await gravar({ quando: naBahia(`${ANO}-05-01`, "08:01"), area: "agenda", acao: "agendamento.criar", alvoTipo: "agendamento", alvoId: agB });
  const cadastroA = await gravar({ quando: naBahia(`${ANO}-05-01`, "08:02"), area: "servicos", acao: "servico.editar", alvoTipo: "servico", alvoId: servicoA.id });
  const bloqueioA = await gravar({
    quando: naBahia(`${ANO}-05-01`, "08:03"),
    area: "agenda",
    acao: "bloqueio.criar",
    alvoTipo: "bloqueio",
    detalhe: { servicos: [{ id: servicoA.id, nome: servicoA.nome }, { id: servicoB.id, nome: servicoB.nome }] },
  });
  const cadastroDaPessoa = await gravar({ quando: naBahia(`${ANO}-05-01`, "08:04"), area: "agenda", acao: "pessoa_atendida.editar", alvoTipo: "pessoa_atendida", alvoId: pessoa.id });
  const conteudo = await gravar({ quando: naBahia(`${ANO}-05-01`, "08:05"), area: "conteudos", acao: "noticia.publicar", alvoTipo: "noticia" });

  it("o ADM geral filtra por serviço: o atendimento, o cadastro do serviço e o bloqueio que o inclui", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const { registros } = await listarAtividade(adm, { ...doAno(ANO), servico: servicoA.id });
    expect(registros.map((r) => r.id)).toEqual([bloqueioA, cadastroA, doServicoA]);
  });

  it("o ADM geral filtra por pessoa atendida: os atendimentos e o cadastro dela", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const { registros } = await listarAtividade(adm, { ...doAno(ANO), atendida: pessoa.id });
    expect(registros.map((r) => r.id)).toEqual([cadastroDaPessoa, doServicoA]);
  });

  it("para quem não vê atendimento, ?servico= e ?atendida= são ignorados", async () => {
    const admCom = await pessoaDaEquipe("ADM_COM");
    const semFiltro = (await listarAtividade(admCom, doAno(ANO))).registros.map((r) => r.id);
    expect(semFiltro).toEqual([conteudo]);
    expect((await listarAtividade(admCom, { ...doAno(ANO), servico: servicoA.id })).registros.map((r) => r.id)).toEqual(semFiltro);
    expect((await listarAtividade(admCom, { ...doAno(ANO), atendida: pessoa.id })).registros.map((r) => r.id)).toEqual(semFiltro);
  });

  it("filtro de serviço ou pessoa que não é id válido devolve vazio, sem erro", async () => {
    const adm = await pessoaDaEquipe("ADM");
    expect((await listarAtividade(adm, { ...doAno(ANO), servico: "x'; drop" })).registros).toEqual([]);
    expect((await listarAtividade(adm, { ...doAno(ANO), atendida: "nada" })).registros).toEqual([]);
  });
});

describe("filtros de pessoa, ação e período (CA-US31.1)", async () => {
  const ANO = 2038;
  const mariana = await pessoaDaEquipe("ADM", "Mariana Souza");
  const carlos = await pessoaDaEquipe("COM", "Carlos Ribeiro");
  const daMariana = await gravar({ quando: naBahia(`${ANO}-02-10`, "07:58"), area: "configuracoes", acao: "categoria.criar", atorId: mariana.id });
  const doCarlos = await gravar({ quando: naBahia(`${ANO}-02-11`, "09:00"), area: "conteudos", acao: "noticia.ocultar", atorId: carlos.id, motivo: "Evento adiado" });
  const doSistema = await gravar({ quando: naBahia(`${ANO}-02-12`, "00:05"), area: "beneficios", acao: "parceiro.vencer" });
  // 23h59 da Bahia do dia 12 já é dia 13 em UTC: tem de ficar no dia 12.
  const fimDoDia = await gravar({ quando: naBahia(`${ANO}-02-12`, "23:59"), area: "conteudos", acao: "noticia.publicar", atorId: carlos.id });

  it("pessoa: só os registros dela, com o motivo e o nome", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const { registros } = await listarAtividade(adm, { ...doAno(ANO), pessoa: carlos.id });
    expect(registros.map((r) => r.id)).toEqual([fimDoDia, doCarlos]);
    expect(registros[1]).toMatchObject({ motivo: "Evento adiado", ator: { nome: "Carlos Ribeiro", perfil: "COM" } });
  });

  it("pessoa “sistema”: só as tarefas automáticas", async () => {
    const adm = await pessoaDaEquipe("ADM");
    expect((await listarAtividade(adm, { ...doAno(ANO), pessoa: "sistema" })).registros.map((r) => r.id)).toEqual([doSistema]);
  });

  it("ação e área", async () => {
    const adm = await pessoaDaEquipe("ADM");
    expect((await listarAtividade(adm, { ...doAno(ANO), acao: "categoria.criar" })).registros.map((r) => r.id)).toEqual([daMariana]);
    expect((await listarAtividade(adm, { ...doAno(ANO), area: "conteudos" })).registros.map((r) => r.id)).toEqual([fimDoDia, doCarlos]);
  });

  it("período pelos dias da Bahia, com as duas pontas", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const dia12 = { periodo: { tipo: "dia" as const, de: `${ANO}-02-12`, ate: `${ANO}-02-12` } };
    expect((await listarAtividade(adm, dia12)).registros.map((r) => r.id)).toEqual([fimDoDia, doSistema]);
    const de10a11 = { periodo: { tipo: "personalizado" as const, de: `${ANO}-02-10`, ate: `${ANO}-02-11` } };
    expect((await listarAtividade(adm, de10a11)).registros.map((r) => r.id)).toEqual([doCarlos, daMariana]);
  });
});

describe("botão Abrir do detalhe (E73)", () => {
  const alvo = (alvoTipo: string, acao = `${alvoTipo}.editar`) => ({ acao, alvoTipo, alvoId: "0190f0c4-0000-7000-8000-000000000001" });

  it("só aparece se a pessoa pode ver o tipo do alvo", async () => {
    const admCom = await pessoaDaEquipe("ADM_COM");
    const adm = await pessoaDaEquipe("ADM");
    expect(enderecoParaAbrir(admCom, alvo("noticia"))).toBe("/painel/conteudos/noticia/0190f0c4-0000-7000-8000-000000000001");
    expect(enderecoParaAbrir(admCom, alvo("edital"))).toBe("/painel/conteudos/documento/0190f0c4-0000-7000-8000-000000000001");
    expect(enderecoParaAbrir(admCom, alvo("pessoa_equipe"))).toBeNull();
    expect(enderecoParaAbrir(admCom, alvo("pessoa_atendida"))).toBeNull();
    expect(enderecoParaAbrir(admCom, alvo("servico"))).toBeNull();
    expect(enderecoParaAbrir(adm, alvo("pessoa_equipe"))).toBe("/painel/equipe");
    expect(enderecoParaAbrir(adm, alvo("pessoa_atendida"))).toBe("/painel/agenda/pessoas/0190f0c4-0000-7000-8000-000000000001");
  });

  it("não aparece no que foi excluído nem em alvo desconhecido", async () => {
    const adm = await pessoaDaEquipe("ADM");
    expect(enderecoParaAbrir(adm, alvo("noticia", "noticia.excluir"))).toBeNull();
    expect(enderecoParaAbrir(adm, alvo("coisa_nova"))).toBeNull();
  });
});

describe("grande volume (~20 mil registros)", async () => {
  const ANO = 2037;
  const TOTAL = 20_000;
  // Um insert só, em ordem cronológica, para o uuidv7 seguir o quando.
  await banco().execute(sql`
    insert into atividade (quando, ator_tipo, acao, area, alvo_tipo, alvo_id, alvo_rotulo)
    select ${naBahia(`${ANO}-01-01`, "00:00").toISOString()}::timestamptz + (n * interval '20 minutes'), 'sistema', 'teste.volume', 'midia', 'teste', n::text, 'Volume ' || n
    from generate_series(0, ${TOTAL - 1}) as n
  `);

  it("anda por todas as páginas pelo cursor, do mais novo ao mais antigo, sem repetir nem pular", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const vistos: string[] = [];
    let depois: string | undefined;
    for (;;) {
      const pagina = await listarAtividade(adm, { ...doAno(ANO), acao: "teste.volume" }, { depois, limite: 1000 });
      vistos.push(...pagina.registros.map((r) => r.alvoId));
      if (!pagina.depois) break;
      depois = pagina.depois;
    }
    expect(vistos).toHaveLength(TOTAL);
    expect(vistos).toEqual(Array.from({ length: TOTAL }, (_, i) => String(TOTAL - 1 - i)));
  });

  it("a primeira página vem com 50 e o cursor", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const pagina = await listarAtividade(adm, doAno(ANO));
    expect(pagina.registros).toHaveLength(50);
    expect(pagina.depois).toBe(pagina.registros.at(-1)!.id);
  });
});
