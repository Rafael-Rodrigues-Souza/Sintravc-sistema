import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { fraseDoRegistro, linhaDoRegistro, nomeDaAcao, paresDoDetalhe, temFrase } from "./textos";

/** Toda ação escrita por extenso no código (`acao: "x.y"`), fora dos testes. */
function acoesGravadasNoCodigo(): string[] {
  const acoes = new Set<string>();
  const andar = (pasta: string) => {
    for (const item of readdirSync(pasta, { withFileTypes: true })) {
      const caminho = join(pasta, item.name);
      if (item.isDirectory()) andar(caminho);
      else if (/\.tsx?$/.test(item.name) && !/\.test\.tsx?$/.test(item.name)) {
        for (const m of readFileSync(caminho, "utf8").matchAll(/\bacao: "([a-z_]+\.[a-z_]+)"/g)) acoes.add(m[1]!);
      }
    }
  };
  andar(join(process.cwd(), "src"));
  return [...acoes].sort();
}

describe("frases da Atividade (E73)", () => {
  it("toda ação gravada no código tem frase", () => {
    const acoes = acoesGravadasNoCodigo();
    expect(acoes.length).toBeGreaterThan(25);
    expect(acoes.filter((a) => !temFrase(a))).toEqual([]);
  });

  it("monta a frase com o objeto e o rótulo, juntando “de o” em “do”", () => {
    expect(fraseDoRegistro({ acao: "noticia.publicar", alvoTipo: "noticia", alvoRotulo: "Assembleia" })).toBe("publicou a notícia “Assembleia”");
    expect(fraseDoRegistro({ acao: "documento.desfazer_arquivamento", alvoTipo: "edital", alvoRotulo: "Edital 12" })).toBe(
      "desfez o arquivamento do edital “Edital 12”",
    );
    expect(fraseDoRegistro({ acao: "categoria.criar", alvoTipo: "categoria", alvoRotulo: "Saúde e segurança" })).toBe("criou a categoria “Saúde e segurança”");
    expect(fraseDoRegistro({ acao: "convite.enviar", alvoTipo: "pessoa_equipe", alvoRotulo: "Paulo Mendes" })).toBe("convidou “Paulo Mendes”");
    expect(fraseDoRegistro({ acao: "acesso.entrar", alvoTipo: "pessoa_equipe", alvoRotulo: "Paulo Mendes" })).toBe("entrou no painel");
    expect(fraseDoRegistro({ acao: "pagina_inicial.publicar", alvoTipo: "pagina_inicial", alvoRotulo: "Página inicial" })).toBe("publicou a página inicial");
  });

  it("o nome da ação no seletor", () => {
    expect(nomeDaAcao("noticia.publicar")).toBe("Publicou a notícia");
    expect(nomeDaAcao("documento.desfazer_arquivamento")).toBe("Desfez o arquivamento do documento");
    expect(nomeDaAcao("agendamento.criar")).toBe("Marcou o atendimento");
    expect(nomeDaAcao("acesso.entrar")).toBe("Entrou no painel");
    expect(nomeDaAcao("coisa.nova")).toBe("coisa.nova");
  });

  it("ação desconhecida não quebra", () => {
    expect(fraseDoRegistro({ acao: "coisa.nova_demais", alvoTipo: "coisa", alvoRotulo: "X" })).toBe("fez “coisa.nova_demais” em “X”");
  });

  it("a linha de baixo leva a área e, no atendimento, o resumo do histórico", () => {
    expect(linhaDoRegistro({ acao: "noticia.ocultar", area: "conteudos", detalhe: {} })).toBe("Conteúdos");
    expect(linhaDoRegistro({ acao: "agendamento.cancelar", area: "agenda", detalhe: { cancelado_por_tipo: "bloqueio" } })).toBe(
      "Agendamentos · Pelo bloqueio de horário",
    );
  });

  it("o detalhe vira pares legíveis, sem a sessão do editor", () => {
    expect(paresDoDetalhe({ sessao: "x", pessoa_atendida: "Gilson", excecao_limite: true, servicos: [{ id: "1", nome: "Salão" }], vazio: null })).toEqual([
      { rotulo: "Pessoa atendida", valor: "Gilson" },
      { rotulo: "Exceção limite", valor: "Sim" },
      { rotulo: "Serviços", valor: "Salão" },
    ]);
  });
});
