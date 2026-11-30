import { describe, expect, it } from "vitest";

import {
  botaoPrincipal,
  conferirCampos,
  diaDoComeco,
  diaDoValidoAte,
  diasParaVencer,
  inicioDoDia,
  linkDoSite,
  situacaoDo,
  textoDoDesconto,
  textoDoPrazo,
  vencimentoDoDia,
  venceEmBreve,
  type CamposParceiro,
} from "./regras";

const LIMITES = { descricaoMax: 120, comoUsarMax: 300 };
// 15/11/2026 às 10h00 na Bahia (UTC-3).
const AGORA = new Date("2026-11-15T13:00:00Z");

const campos = (mudar: Partial<CamposParceiro> = {}): CamposParceiro => ({
  nome: "Farmácia Exemplo",
  descricao: "",
  logoMidiaId: "0190a000-0000-7000-8000-000000000001",
  categoriaId: "0190a000-0000-7000-8000-000000000002",
  desconto: "20",
  descontoNaoDivulgado: false,
  comoUsar: "",
  publico: "associado",
  comecaEm: "",
  validoAte: "",
  enderecoOuSite: "",
  ...mudar,
});

describe("dias no horário da Bahia", () => {
  it("“Começa em” vale desde as 00h00 do dia na Bahia", () => {
    expect(inicioDoDia("2026-11-15")?.toISOString()).toBe("2026-11-15T03:00:00.000Z");
  });

  it("“Válido até” vale até as 23h59: vence às 00h00 do dia seguinte", () => {
    expect(vencimentoDoDia("2026-12-31")?.toISOString()).toBe("2027-01-01T03:00:00.000Z");
  });

  it("volta dos instantes para os dias da tela", () => {
    expect(diaDoComeco(inicioDoDia("2026-11-15")!)).toBe("2026-11-15");
    expect(diaDoValidoAte(vencimentoDoDia("2026-12-31")!)).toBe("2026-12-31");
  });

  it("recusa dia que não existe", () => {
    expect(inicioDoDia("2026-02-30")).toBeNull();
    expect(vencimentoDoDia("2026-13-01")).toBeNull();
  });
});

describe("situacaoDo (o site segue o relógio)", () => {
  const publicado = { estado: "publicado" as const, comecaEm: null, venceEm: null };

  it("rascunho e arquivado ficam como estão", () => {
    expect(situacaoDo({ ...publicado, estado: "rascunho" }, AGORA)).toBe("rascunho");
    expect(situacaoDo({ ...publicado, estado: "arquivado" }, AGORA)).toBe("arquivado");
  });

  it("agendado com o começo já passado está no site, mesmo sem a T06", () => {
    expect(situacaoDo({ estado: "agendado", comecaEm: inicioDoDia("2026-11-15"), venceEm: null }, AGORA)).toBe("no_site");
  });

  it("começo no futuro é agendado", () => {
    expect(situacaoDo({ estado: "agendado", comecaEm: inicioDoDia("2026-11-16"), venceEm: null }, AGORA)).toBe("agendado");
  });

  it("no último dia ainda está no site; no dia seguinte, conta como arquivado", () => {
    const venceHoje = { ...publicado, venceEm: vencimentoDoDia("2026-11-15") };
    expect(situacaoDo(venceHoje, AGORA)).toBe("no_site");
    expect(situacaoDo(venceHoje, new Date("2026-11-16T02:59:59Z"))).toBe("no_site");
    expect(situacaoDo(venceHoje, new Date("2026-11-16T03:00:00Z"))).toBe("arquivado");
  });
});

describe("alerta P5", () => {
  it("conta os dias até o último dia de validade", () => {
    expect(diasParaVencer(vencimentoDoDia("2026-11-15")!, AGORA)).toBe(0);
    expect(diasParaVencer(vencimentoDoDia("2026-12-03")!, AGORA)).toBe(18);
  });

  it("só o parceiro no site que vence em até N dias", () => {
    const parceiro = (validoAte: string, estado: "publicado" | "rascunho" = "publicado") => ({
      estado,
      comecaEm: null,
      venceEm: vencimentoDoDia(validoAte),
    });
    expect(venceEmBreve(parceiro("2026-12-15"), AGORA, 30)).toBe(true);
    expect(venceEmBreve(parceiro("2026-12-16"), AGORA, 30)).toBe(false);
    expect(venceEmBreve(parceiro("2026-12-01", "rascunho"), AGORA, 30)).toBe(false);
    expect(venceEmBreve({ estado: "publicado", comecaEm: null, venceEm: null }, AGORA, 30)).toBe(false);
  });

  it("escreve o prazo", () => {
    expect([0, 1, 18].map(textoDoPrazo)).toEqual(["vence hoje", "vence amanhã", "vence em 18 dias"]);
  });
});

describe("conferirCampos", () => {
  it("o rascunho pede só o nome", () => {
    const r = conferirCampos(campos({ logoMidiaId: "", categoriaId: "", desconto: "" }), "rascunho", LIMITES, AGORA);
    expect(r.ok).toBe(true);
  });

  it("publicar pede logo, categoria e desconto", () => {
    expect(conferirCampos(campos({ logoMidiaId: "" }), "publicar", LIMITES, AGORA)).toMatchObject({ ok: false, campo: "logo" });
    expect(conferirCampos(campos({ categoriaId: "" }), "publicar", LIMITES, AGORA)).toMatchObject({ ok: false, campo: "categoria" });
    expect(conferirCampos(campos({ desconto: "" }), "publicar", LIMITES, AGORA)).toMatchObject({ ok: false, campo: "desconto" });
  });

  it("“Não divulgar o valor”: publica sem percentual e o desconto fica vazio (E64)", () => {
    const r = conferirCampos(campos({ desconto: "", descontoNaoDivulgado: true }), "publicar", LIMITES, AGORA);
    expect(r).toMatchObject({ ok: true, dados: { descontoPct: null, descontoNaoDivulgado: true } });
    const comValor = conferirCampos(campos({ desconto: "15", descontoNaoDivulgado: true }), "publicar", LIMITES, AGORA);
    expect(comValor).toMatchObject({ ok: true, dados: { descontoPct: null, descontoNaoDivulgado: true } });
  });

  it("com a opção desligada, o percentual continua obrigatório para publicar", () => {
    const r = conferirCampos(campos({ desconto: "", descontoNaoDivulgado: false }), "publicar", LIMITES, AGORA);
    expect(r).toMatchObject({ ok: false, campo: "desconto" });
    const ok = conferirCampos(campos({ desconto: "20" }), "publicar", LIMITES, AGORA);
    expect(ok).toMatchObject({ ok: true, dados: { descontoPct: 20, descontoNaoDivulgado: false } });
  });

  it("o desconto é inteiro de 0 a 100, com ou sem o %", () => {
    expect(conferirCampos(campos({ desconto: "101" }), "rascunho", LIMITES, AGORA)).toMatchObject({ ok: false, campo: "desconto" });
    expect(conferirCampos(campos({ desconto: "12,5" }), "rascunho", LIMITES, AGORA)).toMatchObject({ ok: false, campo: "desconto" });
    expect(conferirCampos(campos({ desconto: "-1" }), "rascunho", LIMITES, AGORA)).toMatchObject({ ok: false, campo: "desconto" });
    const r = conferirCampos(campos({ desconto: "0 %" }), "publicar", LIMITES, AGORA);
    expect(r.ok && r.dados.descontoPct).toBe(0);
  });

  it("os limites de texto vêm do Parametro", () => {
    const r = conferirCampos(campos({ descricao: "x".repeat(121) }), "rascunho", LIMITES, AGORA);
    expect(r).toMatchObject({ ok: false, campo: "descricao", mensagem: "A descrição pode ter até 120 caracteres." });
  });

  it("“Válido até” não pode ser antes do “Começa em”; no mesmo dia pode", () => {
    expect(conferirCampos(campos({ comecaEm: "2026-12-10", validoAte: "2026-12-09" }), "rascunho", LIMITES, AGORA)).toMatchObject({
      ok: false,
      campo: "validoAte",
    });
    expect(conferirCampos(campos({ comecaEm: "2026-12-10", validoAte: "2026-12-10" }), "publicar", LIMITES, AGORA).ok).toBe(true);
  });

  it("não publica com o “Válido até” no passado; hoje ainda vale", () => {
    expect(conferirCampos(campos({ validoAte: "2026-11-14" }), "publicar", LIMITES, AGORA)).toMatchObject({ ok: false, campo: "validoAte" });
    expect(conferirCampos(campos({ validoAte: "2026-11-15" }), "publicar", LIMITES, AGORA).ok).toBe(true);
    expect(conferirCampos(campos({ validoAte: "2026-11-14" }), "rascunho", LIMITES, AGORA).ok).toBe(true);
  });

  it("guarda os instantes do período", () => {
    const r = conferirCampos(campos({ comecaEm: "2026-11-20", validoAte: "2026-12-31" }), "publicar", LIMITES, AGORA);
    expect(r.ok && r.dados.comecaEm?.toISOString()).toBe("2026-11-20T03:00:00.000Z");
    expect(r.ok && r.dados.venceEm?.toISOString()).toBe("2027-01-01T03:00:00.000Z");
  });

  it("recusa público fora da lista", () => {
    expect(conferirCampos(campos({ publico: "todos" }), "rascunho", LIMITES, AGORA)).toMatchObject({ ok: false, campo: "publico" });
  });
});

describe("textos e botões", () => {
  it("só http e https viram link", () => {
    expect(linkDoSite("https://exemplo.com.br/desconto")).toBe("https://exemplo.com.br/desconto");
    expect(linkDoSite("javascript:alert(1)")).toBeNull();
    expect(linkDoSite("Rua Exemplo, 100 – Centro")).toBeNull();
    expect(linkDoSite(null)).toBeNull();
  });

  it("o botão principal diz o que vai acontecer", () => {
    const amanha = inicioDoDia("2026-11-16");
    expect(botaoPrincipal("rascunho", null, AGORA)).toBe("Publicar parceiro");
    expect(botaoPrincipal("rascunho", amanha, AGORA)).toBe("Agendar parceiro");
    expect(botaoPrincipal("no_site", null, AGORA)).toBe("Salvar alterações");
    expect(botaoPrincipal("agendado", amanha, AGORA)).toBe("Salvar alterações");
    expect(botaoPrincipal("agendado", null, AGORA)).toBe("Publicar parceiro");
    expect(botaoPrincipal("no_site", amanha, AGORA)).toBe("Agendar parceiro");
  });
});

describe("selo do desconto no site (E64)", () => {
  it("segue a opção “Não divulgar o valor”, não o percentual vazio", () => {
    expect(textoDoDesconto({ descontoPct: 15, descontoNaoDivulgado: true })).toBe("Desconto para associados");
    expect(textoDoDesconto({ descontoPct: null, descontoNaoDivulgado: false })).toBeNull();
    expect(textoDoDesconto({ descontoPct: 20, descontoNaoDivulgado: false })).toBe("20% de desconto");
  });
});
