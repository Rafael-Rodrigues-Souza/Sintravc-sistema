import { describe, expect, it } from "vitest";

import { areasDoPainel, exigir, perfisConvidaveis, pode, SemPermissao, type Quem } from ".";

// Expectativas copiadas à mão do spec §4 (✔ = S, — = N). Os casos ◐ estão mais abaixo.
const adm: Quem = { tipo: "equipe", id: "adm-1", perfil: "ADM" };
const admCom: Quem = { tipo: "equipe", id: "admcom-1", perfil: "ADM_COM" };
const admAtd: Quem = { tipo: "equipe", id: "admatd-1", perfil: "ADM_ATD" };
const com: Quem = { tipo: "equipe", id: "com-1", perfil: "COM" };
const atd: Quem = { tipo: "equipe", id: "atd-1", perfil: "ATD" };
const ass: Quem = { tipo: "associado", id: "ass-1" };
const vis: Quem = { tipo: "visitante" };

const COLUNAS = ["ADM", "ADM_COM", "ADM_ATD", "COM", "ATD", "ASS", "VIS"] as const;
type Coluna = (typeof COLUNAS)[number];
type Colunas = Record<Coluna, boolean>;
type Linha = [string, (q: Quem) => boolean, Colunas];
const S = true;
const N = false;

/** Monta as colunas na ordem da tabela do spec §4: ADM, ADM_COM, ADM_ATD, COM, ATD, ASS, VIS. */
function c(...valores: [boolean, boolean, boolean, boolean, boolean, boolean, boolean]): Colunas {
  return Object.fromEntries(COLUNAS.map((coluna, i) => [coluna, valores[i]])) as Colunas;
}

const SO_ADM = c(S, N, N, N, N, N, N);
const ADMS_DA_COMUNICACAO = c(S, S, N, N, N, N, N);
const COMUNICACAO = c(S, S, N, S, N, N, N);
const ATENDIMENTO = c(S, N, S, N, S, N, N);
const NINGUEM = c(N, N, N, N, N, N, N);

const matriz: Linha[] = [
  ["Ver o site público", (q) => pode(q, "ver", { tipo: "site_publico" }), c(S, S, S, S, S, S, S)],
  ...(["criar", "editar", "publicar", "agendar", "ocultar", "arquivar", "restaurar"] as const).map(
    (acao): Linha => [
      `Notícia: ${acao} (de qualquer autor)`,
      (q) => pode(q, acao, { tipo: "noticia", autorId: "outra-pessoa" }),
      COMUNICACAO,
    ],
  ),
  ["Fixar notícia", (q) => pode(q, "fixar", { tipo: "noticia" }), COMUNICACAO],
  ["Ver versões da notícia", (q) => pode(q, "ver_versoes", { tipo: "noticia" }), COMUNICACAO],
  ["Restaurar versão da notícia", (q) => pode(q, "restaurar_versao", { tipo: "noticia" }), COMUNICACAO],
  ...(
    ["criar", "editar", "publicar", "agendar", "substituir", "ocultar", "arquivar", "restaurar", "ver_versoes", "restaurar_versao"] as const
  ).map(
    (acao): Linha => [`Edital, acordo e convenção: ${acao}`, (q) => pode(q, acao, { tipo: "documento" }), ADMS_DA_COMUNICACAO],
  ),
  ["Edital, acordo e convenção: excluir rascunho nunca publicado", (q) => pode(q, "excluir", { tipo: "documento", jaPublicado: false }), ADMS_DA_COMUNICACAO],
  ["Edital, acordo e convenção: excluir o que já foi ao ar", (q) => pode(q, "excluir", { tipo: "documento", jaPublicado: true }), NINGUEM],
  ["Edital, acordo e convenção: ver no painel", (q) => pode(q, "ver", { tipo: "documento" }), COMUNICACAO],
  ["Edital, acordo e convenção: baixar no painel", (q) => pode(q, "baixar", { tipo: "documento" }), COMUNICACAO],
  ["Comunicados", (q) => pode(q, "gerenciar", { tipo: "comunicado" }), COMUNICACAO],
  ["Rádio Chofer", (q) => pode(q, "gerenciar", { tipo: "radio" }), COMUNICACAO],
  ["Página inicial (destaques)", (q) => pode(q, "gerenciar", { tipo: "pagina_inicial" }), COMUNICACAO],
  ["Mídia: ver", (q) => pode(q, "ver", { tipo: "midia" }), COMUNICACAO],
  ["Mídia: enviar", (q) => pode(q, "enviar", { tipo: "midia" }), COMUNICACAO],
  ["Mídia: editar texto alternativo", (q) => pode(q, "editar_alt", { tipo: "midia" }), COMUNICACAO],
  ["Mídia: excluir sem uso", (q) => pode(q, "excluir", { tipo: "midia", emUso: false }), COMUNICACAO],
  ["Benefícios (parceiros): ver", (q) => pode(q, "ver", { tipo: "beneficio" }), ADMS_DA_COMUNICACAO],
  ["Benefícios (parceiros)", (q) => pode(q, "gerenciar", { tipo: "beneficio" }), ADMS_DA_COMUNICACAO],
  ["Categorias", (q) => pode(q, "gerenciar", { tipo: "categoria" }), ADMS_DA_COMUNICACAO],
  ["Configurações › Site", (q) => pode(q, "gerenciar", { tipo: "config_site" }), ADMS_DA_COMUNICACAO],
  ["Equipe: ver", (q) => pode(q, "ver", { tipo: "equipe" }), SO_ADM],
  ...(["convidar", "editar", "nova_senha", "redefinir_duas_etapas", "desativar", "reativar"] as const).map(
    (acao): Linha => [`Equipe: ${acao}`, (q) => pode(q, acao, { tipo: "equipe" }), SO_ADM],
  ),
  ["Atividade: ver", (q) => pode(q, "ver", { tipo: "atividade" }), ADMS_DA_COMUNICACAO],
  ["Atividade: ver todas as áreas", (q) => pode(q, "ver_todas_as_areas", { tipo: "atividade" }), SO_ADM],
  ["Atividade: exportar", (q) => pode(q, "exportar", { tipo: "atividade" }), SO_ADM],
  ["Visão geral", (q) => pode(q, "ver", { tipo: "visao_geral" }), COMUNICACAO],
  ["Notificações do painel", (q) => pode(q, "ver", { tipo: "notificacao_painel" }), c(S, S, S, S, S, N, N)],
  ...(["criar", "alterar_cadastro", "abrir_no_site"] as const).map(
    (acao): Linha => [
      `Serviços: ${acao} (nome, ícone, limite, responsáveis, abrir no site)`,
      (q) => pode(q, acao, { tipo: "servico", responsaveisIds: ["atd-1"] }),
      SO_ADM,
    ],
  ),
  ["Serviços: abrir a área", (q) => pode(q, "ver", { tipo: "servico", responsaveisIds: [] }), ATENDIMENTO],
  ["Agenda: ver grade e nomes (todos os serviços)", (q) => pode(q, "ver", { tipo: "agenda" }), ATENDIMENTO],
  ...(["ver", "cadastrar", "editar"] as const).map(
    (acao): Linha => [`Pessoas atendidas: ${acao} (E67)`, (q) => pode(q, acao, { tipo: "pessoa_atendida" }), ATENDIMENTO],
  ),
  ["Relatórios: abrir a área", (q) => pode(q, "abrir", { tipo: "relatorio" }), ATENDIMENTO],
  ["Filiar-se (WhatsApp)", (q) => pode(q, "filiar_se", { tipo: "filiacao" }), c(N, N, N, N, N, N, S)],
];

describe("pode(): cada linha da matriz do spec §4", () => {
  const pessoas: Record<Coluna, Quem> = { ADM: adm, ADM_COM: admCom, ADM_ATD: admAtd, COM: com, ATD: atd, ASS: ass, VIS: vis };
  for (const [linha, chamar, esperado] of matriz) {
    for (const perfil of COLUNAS) {
      it(`${linha} · ${perfil}: ${esperado[perfil] ? "pode" : "não pode"}`, () => {
        expect(chamar(pessoas[perfil])).toBe(esperado[perfil]);
      });
    }
  }
});

describe("pode(): linhas condicionais (◐)", () => {
  it("Notícia: o ADM exclui rascunho nunca publicado de qualquer autor", () => {
    expect(pode(adm, "excluir", { tipo: "noticia", autorId: "com-1", jaPublicado: false })).toBe(true);
  });

  it("Notícia e comunicado: o ADM Comunicação exclui rascunho nunca publicado de qualquer autor (E65)", () => {
    expect(pode(admCom, "excluir", { tipo: "noticia", autorId: "com-1", jaPublicado: false })).toBe(true);
    expect(pode(admCom, "excluir", { tipo: "comunicado", criadoPorId: "com-1", jaPublicado: false })).toBe(true);
    expect(pode(admCom, "excluir", { tipo: "noticia", autorId: "com-1", jaPublicado: true })).toBe(false);
    expect(pode(admAtd, "excluir", { tipo: "noticia", autorId: "admatd-1", jaPublicado: false })).toBe(false);
  });

  it("Notícia: o COM exclui só o rascunho nunca publicado de que é autor", () => {
    expect(pode(com, "excluir", { tipo: "noticia", autorId: "com-1", jaPublicado: false })).toBe(true);
    expect(pode(com, "excluir", { tipo: "noticia", autorId: "com-2", jaPublicado: false })).toBe(false);
  });

  it("Notícia: ninguém exclui notícia que já foi publicada", () => {
    expect(pode(adm, "excluir", { tipo: "noticia", autorId: "adm-1", jaPublicado: true })).toBe(false);
    expect(pode(com, "excluir", { tipo: "noticia", autorId: "com-1", jaPublicado: true })).toBe(false);
  });

  it("Notícia: sem saber o autor e se já foi publicada, a exclusão é negada", () => {
    expect(pode(adm, "excluir", { tipo: "noticia" })).toBe(false);
  });

  it("Comunicado: o ADM exclui rascunho nunca publicado de qualquer pessoa; a COM, só o que criou (E07)", () => {
    expect(pode(adm, "excluir", { tipo: "comunicado", criadoPorId: "com-1", jaPublicado: false })).toBe(true);
    expect(pode(com, "excluir", { tipo: "comunicado", criadoPorId: "com-1", jaPublicado: false })).toBe(true);
    expect(pode(com, "excluir", { tipo: "comunicado", criadoPorId: "com-2", jaPublicado: false })).toBe(false);
  });

  it("Comunicado: ninguém exclui o que já foi ao ar, e o ATD não exclui nada", () => {
    expect(pode(adm, "excluir", { tipo: "comunicado", criadoPorId: "adm-1", jaPublicado: true })).toBe(false);
    expect(pode(atd, "excluir", { tipo: "comunicado", criadoPorId: "atd-1", jaPublicado: false })).toBe(false);
    expect(pode(adm, "excluir", { tipo: "comunicado" })).toBe(false);
  });

  it("Mídia: não se exclui mídia em uso, nem sem saber se está em uso", () => {
    expect(pode(adm, "excluir", { tipo: "midia", emUso: true })).toBe(false);
    expect(pode(adm, "excluir", { tipo: "midia" })).toBe(false);
  });

  const doAtd = { responsaveisIds: ["atd-1"] };
  const deOutro = { responsaveisIds: ["atd-2"] };

  for (const acao of ["alterar_funcionamento", "bloquear_horario"] as const) {
    it(`Serviços: ${acao} — ADM em qualquer serviço, ATD só nos seus, COM e ADM Comunicação nunca`, () => {
      expect(pode(adm, acao, { tipo: "servico", ...deOutro })).toBe(true);
      expect(pode(atd, acao, { tipo: "servico", ...doAtd })).toBe(true);
      expect(pode(atd, acao, { tipo: "servico", ...deOutro })).toBe(false);
      expect(pode(com, acao, { tipo: "servico", ...doAtd })).toBe(false);
      expect(pode(admCom, acao, { tipo: "servico", ...doAtd })).toBe(false);
    });
  }

  it("Serviços: o ADM Atendimento bloqueia horário em qualquer serviço, mas não edita o funcionamento (E65)", () => {
    expect(pode(admAtd, "bloquear_horario", { tipo: "servico", ...deOutro })).toBe(true);
    expect(pode(admAtd, "alterar_funcionamento", { tipo: "servico", ...deOutro })).toBe(false);
    expect(pode(admAtd, "alterar_funcionamento", { tipo: "servico", responsaveisIds: ["admatd-1"] })).toBe(false);
  });

  for (const acao of [
    "abrir_detalhe",
    "registrar_presenca",
    "corrigir_presenca",
    "cancelar",
    "remarcar",
    "agendar_balcao",
    "conceder_excecao",
  ] as const) {
    it(`Agenda: ${acao} — ADM e ADM Atendimento em qualquer serviço, ATD só nos seus, COM e ADM Comunicação nunca`, () => {
      expect(pode(adm, acao, { tipo: "agenda", servico: deOutro })).toBe(true);
      expect(pode(admAtd, acao, { tipo: "agenda", servico: deOutro })).toBe(true);
      expect(pode(admAtd, acao, { tipo: "agenda" })).toBe(true);
      expect(pode(admCom, acao, { tipo: "agenda", servico: doAtd })).toBe(false);
      expect(pode(atd, acao, { tipo: "agenda", servico: doAtd })).toBe(true);
      expect(pode(atd, acao, { tipo: "agenda", servico: deOutro })).toBe(false);
      expect(pode(atd, acao, { tipo: "agenda" })).toBe(false);
      expect(pode(com, acao, { tipo: "agenda", servico: doAtd })).toBe(false);
    });
  }

  it("Agenda: exceção à suspensão só para ADM e ADM Atendimento, nem para o ATD responsável (E68)", () => {
    expect(pode(adm, "excecao_suspensao", { tipo: "agenda", servico: deOutro })).toBe(true);
    expect(pode(admAtd, "excecao_suspensao", { tipo: "agenda", servico: deOutro })).toBe(true);
    expect(pode(atd, "excecao_suspensao", { tipo: "agenda", servico: doAtd })).toBe(false);
    expect(pode(admCom, "excecao_suspensao", { tipo: "agenda", servico: doAtd })).toBe(false);
    expect(pode(com, "excecao_suspensao", { tipo: "agenda", servico: doAtd })).toBe(false);
    expect([adm, admAtd, admCom, com, atd].filter((q) => pode(q, "receber_resumo_pendentes", { tipo: "agenda" })).map((q) => q.perfil)).toEqual(["ADM", "ADM_ATD"]);
  });

  it("Histórico do associado: ADM e ADM Atendimento veem tudo; ATD só o dos seus serviços; COM nada", () => {
    expect(pode(adm, "ver", { tipo: "historico_associado" })).toBe(true);
    expect(pode(admAtd, "ver", { tipo: "historico_associado", servico: deOutro })).toBe(true);
    expect(pode(admCom, "ver", { tipo: "historico_associado", servico: doAtd })).toBe(false);
    expect(pode(atd, "ver", { tipo: "historico_associado", servico: doAtd })).toBe(true);
    expect(pode(atd, "ver", { tipo: "historico_associado", servico: deOutro })).toBe(false);
    expect(pode(atd, "ver", { tipo: "historico_associado" })).toBe(false);
    expect(pode(com, "ver", { tipo: "historico_associado", servico: doAtd })).toBe(false);
  });

  for (const acao of ["ver", "exportar"] as const) {
    it(`Relatórios: ${acao} — ADM e ADM Atendimento todos; ATD só os seus serviços; COM nada`, () => {
      expect(pode(adm, acao, { tipo: "relatorio", servicos: [deOutro, doAtd] })).toBe(true);
      expect(pode(admAtd, acao, { tipo: "relatorio", servicos: [deOutro, doAtd] })).toBe(true);
      expect(pode(admCom, acao, { tipo: "relatorio", servicos: [doAtd] })).toBe(false);
      expect(pode(atd, acao, { tipo: "relatorio", servicos: [doAtd] })).toBe(true);
      expect(pode(atd, acao, { tipo: "relatorio", servicos: [doAtd, deOutro] })).toBe(false);
      expect(pode(com, acao, { tipo: "relatorio", servicos: [doAtd] })).toBe(false);
    });
  }

  it("Meu perfil (foto e nome): cada pessoa da equipe só o próprio, e sem saber de quem é, ninguém (E78)", () => {
    for (const q of [adm, admCom, admAtd, com, atd]) {
      if (q.tipo !== "equipe") throw new Error("pessoa da equipe");
      expect(pode(q, "editar", { tipo: "perfil_proprio", pessoaId: q.id })).toBe(true);
      expect(pode(q, "editar", { tipo: "perfil_proprio", pessoaId: "outra-pessoa" })).toBe(false);
      expect(pode(q, "editar", { tipo: "perfil_proprio" })).toBe(false);
    }
    expect(pode(ass, "editar", { tipo: "perfil_proprio", pessoaId: "ass-1" })).toBe(false);
    expect(pode(vis, "editar", { tipo: "perfil_proprio", pessoaId: "x" })).toBe(false);
  });

  it("Ver a foto de perfil: só a dona, nem o ADM vê a de outra pessoa (E78)", () => {
    for (const q of [adm, admCom, admAtd, com, atd]) {
      if (q.tipo !== "equipe") throw new Error("pessoa da equipe");
      expect(pode(q, "ver", { tipo: "perfil_proprio", pessoaId: q.id })).toBe(true);
      expect(pode(q, "ver", { tipo: "perfil_proprio", pessoaId: "outra-pessoa" })).toBe(false);
      expect(pode(q, "ver", { tipo: "perfil_proprio" })).toBe(false);
    }
    expect(pode(ass, "ver", { tipo: "perfil_proprio", pessoaId: "ass-1" })).toBe(false);
    expect(pode(vis, "ver", { tipo: "perfil_proprio", pessoaId: "x" })).toBe(false);
  });

  it("Área do associado: só o próprio associado, com os próprios dados", () => {
    expect(pode(ass, "ver", { tipo: "area_associado", associadoId: "ass-1" })).toBe(true);
    expect(pode(ass, "ver", { tipo: "area_associado", associadoId: "ass-2" })).toBe(false);
    for (const q of [adm, admCom, admAtd, com, atd, vis]) {
      expect(pode(q, "ver", { tipo: "area_associado", associadoId: "ass-1" })).toBe(false);
    }
  });
});

describe("pode(): o que não está na matriz é negado", () => {
  it("ação desconhecida (vinda de fora, sem o TypeScript) dá não, até para o ADM", () => {
    for (const acao of ["apagar_tudo", "constructor", "toString", "__proto__"]) {
      expect(pode(adm, acao as never, { tipo: "equipe" })).toBe(false);
    }
  });
});

describe("exigir()", () => {
  it("não faz nada quando pode", () => {
    expect(() => exigir(adm, "convidar", { tipo: "equipe" })).not.toThrow();
  });

  it("lança SemPermissao quando não pode", () => {
    expect(() => exigir(com, "convidar", { tipo: "equipe" })).toThrow(SemPermissao);
  });
});

describe("areasDoPainel(): o menu sai da mesma função", () => {
  it("COM vê Visão geral, Conteúdos, Comunicados, Rádio Chofer, Página inicial e Mídia (CA-US29.1)", () => {
    expect(areasDoPainel(com)).toEqual([
      "visao_geral",
      "conteudos",
      "comunicados",
      "radio",
      "pagina_inicial",
      "midia",
    ]);
  });

  it("ADM vê também Benefícios, Agenda (E67), Serviços (E66), Atividade, Equipe e Configurações; sem Relatórios", () => {
    expect(areasDoPainel(adm)).toEqual([
      "visao_geral",
      "conteudos",
      "comunicados",
      "radio",
      "pagina_inicial",
      "midia",
      "beneficios",
      "agenda",
      "servicos",
      "atividade",
      "equipe",
      "configuracoes",
    ]);
  });

  it("ADM Comunicação vê o que a COM vê, mais Benefícios, Atividade e Configurações; sem Equipe (E65)", () => {
    expect(areasDoPainel(admCom)).toEqual([
      "visao_geral",
      "conteudos",
      "comunicados",
      "radio",
      "pagina_inicial",
      "midia",
      "beneficios",
      "atividade",
      "configuracoes",
    ]);
    expect(areasDoPainel(admCom, { fase: 2 })).toEqual(areasDoPainel(admCom));
  });

  it("ADM Atendimento: Agenda (E67, com a aba Relatórios do E69) e Serviços (E66)", () => {
    expect(areasDoPainel(admAtd)).toEqual(["agenda", "servicos"]);
    expect(areasDoPainel(admAtd, { fase: 2 })).toEqual(["agenda", "servicos"]);
  });

  it("Na Fase 1, o ATD vê Agenda (E67) e Serviços (E66)", () => {
    expect(areasDoPainel(atd)).toEqual(["agenda", "servicos"]);
  });

  it("Relatórios não é mais área do menu: é a aba da Agenda (E69)", () => {
    expect(areasDoPainel(atd, { fase: 2 })).toEqual(["agenda", "servicos"]);
    expect(areasDoPainel(adm, { fase: 2 })).not.toContain("relatorios");
  });

  it("Associado e visitante não têm menu de painel", () => {
    expect(areasDoPainel(ass)).toEqual([]);
    expect(areasDoPainel(vis)).toEqual([]);
  });
});

describe("perfisConvidaveis(): perfis do modal Convidar pessoa", () => {
  it("na Fase 1, com Serviços aberto (E66), os cinco perfis: o Atendimento e o ADM Atendimento entram sozinhos (CA-US29.3, E65)", () => {
    expect(perfisConvidaveis(1)).toEqual(["ADM", "ADM_COM", "ADM_ATD", "COM", "ATD"]);
  });

  it("antes de qualquer fase, nenhum perfil", () => {
    expect(perfisConvidaveis(0)).toEqual([]);
  });

  it("com as áreas de atendimento abertas, os cinco perfis", () => {
    expect(perfisConvidaveis(2)).toEqual(["ADM", "ADM_COM", "ADM_ATD", "COM", "ATD"]);
  });
});
