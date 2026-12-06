import "./carregar-env";

import { and, eq, sql } from "drizzle-orm";
import sharp from "sharp";

import type { CorDaCategoria } from "@/lib/categorias/regras";
import { bahiaEmCampos, somarDias } from "@/lib/datas";
import { banco, fecharBanco } from "@/lib/db";
import { categoria, midia, midiaUso, parceiro, pessoaEquipe } from "@/lib/db/schema";
import { enviarMidia } from "@/lib/midia/enviar";
import { salvarParceiro } from "@/lib/parceiros/parceiros";
import { inicioDoDia, vencimentoDoDia, type EstadoParceiro, type Publico } from "@/lib/parceiros/regras";
import type { QuemDaEquipe } from "@/lib/permissoes";
import { filaEmMemoria } from "@/lib/tarefas/fila";

// SÓ PARA DESENVOLVIMENTO (#19). Cadastra parceiros fictícios na área Benefícios, para conferir o
// painel e a página Sindicato › Benefícios (E64). Nenhuma marca real: os nomes terminam em
// “(exemplo)” e os logos são gerados aqui (quadrado colorido com as iniciais). As datas contam a
// partir de hoje: um agendado, um que vence em breve (aviso P5), um arquivado e um vencido que ainda
// está como Publicado (para conferir a varredura: pnpm dev:parceiros-varrer).
//
// Rodar de novo não duplica nada: acha cada parceiro pelo nome e cada logo pelo nome do arquivo e
// atualiza o que já existe (as datas voltam a contar a partir de hoje).
//
// Uso: pnpm dev:beneficios-exemplo

type Cenario = "no_site" | "agendado" | "vencendo" | "arquivado" | "vencido";

const CATEGORIAS = [
  { nome: "Saúde", cor: "vermelho" },
  { nome: "Educação", cor: "azul" },
  { nome: "Serviços", cor: "aviso" },
] as const;

const PARCEIROS: {
  nome: string;
  categoria: (typeof CATEGORIAS)[number]["nome"];
  /** null = “Não divulgar o valor” (E64). */
  desconto: number | null;
  descricao: string;
  comoUsar: string;
  publico: Publico;
  cenario: Cenario;
  cor: string;
}[] = [
  {
    nome: "Farmácia Bem-Estar (exemplo)",
    categoria: "Saúde",
    desconto: 20,
    descricao: "Desconto em medicamentos e perfumaria.",
    comoUsar: "Apresente o passe físico no caixa.",
    publico: "associado_dependentes",
    cenario: "no_site",
    cor: "#0b6e4f",
  },
  {
    nome: "Clínica Sorriso (exemplo)",
    categoria: "Saúde",
    desconto: 30,
    descricao: "Desconto em consultas e limpeza.",
    comoUsar: "Agende pelo telefone e leve o passe físico.",
    publico: "associado",
    cenario: "vencendo",
    cor: "#1b7fb5",
  },
  {
    nome: "Escola de Idiomas (exemplo)",
    categoria: "Educação",
    desconto: null,
    descricao: "Desconto na mensalidade dos cursos.",
    comoUsar: "Informe na matrícula que é associado.",
    publico: "associado_dependentes",
    cenario: "no_site",
    cor: "#5b3f9e",
  },
  {
    nome: "Curso Técnico (exemplo)",
    categoria: "Educação",
    desconto: 15,
    descricao: "Desconto em cursos técnicos noturnos.",
    comoUsar: "Leve o passe físico na secretaria.",
    publico: "associado",
    cenario: "agendado",
    cor: "#b5531b",
  },
  {
    nome: "Lavanderia Rápida (exemplo)",
    categoria: "Serviços",
    desconto: 10,
    descricao: "Desconto em lavagem de uniformes.",
    comoUsar: "Apresente o passe físico na entrega.",
    publico: "associado",
    cenario: "no_site",
    cor: "#2f5d8a",
  },
  {
    nome: "Ótica Visão (exemplo)",
    categoria: "Saúde",
    desconto: 12,
    descricao: "Desconto em armações e lentes.",
    comoUsar: "Apresente o passe físico na loja.",
    publico: "associado_dependentes",
    cenario: "arquivado",
    cor: "#8a2f5d",
  },
  {
    nome: "Chaveiro Centro (exemplo)",
    categoria: "Serviços",
    desconto: 5,
    descricao: "Desconto em cópias de chaves.",
    comoUsar: "Apresente o passe físico no balcão.",
    publico: "associado",
    cenario: "vencido",
    cor: "#6b6b2f",
  },
];

const slug = (nome: string) =>
  nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function iniciais(nome: string) {
  const palavras = nome.replace(/\(.*\)/, "").trim().split(/\s+/);
  return ((palavras[0]?.[0] ?? "") + (palavras[1]?.[0] ?? "")).toUpperCase();
}

/** O logo de teste: quadrado colorido com as iniciais. Acha pelo nome do arquivo ou envia pela Mídia. */
async function logoDeTeste(quem: QuemDaEquipe, nome: string, cor: string) {
  const arquivo = `logo-exemplo-${slug(nome)}.png`;
  const [existente] = await banco().select({ id: midia.id }).from(midia).where(eq(midia.nomeArquivo, arquivo)).limit(1);
  if (existente) return existente.id;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400">
    <rect width="400" height="400" rx="72" fill="${cor}"/>
    <text x="200" y="250" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="150" fill="#ffffff">${iniciais(nome)}</text>
  </svg>`;
  const bytes = await sharp(Buffer.from(svg)).png().toBuffer();
  const { id } = await enviarMidia({ bytes: new Uint8Array(bytes), nome: arquivo }, { quem });
  await banco().update(midia).set({ alt: `Logo de teste de ${nome}` }).where(eq(midia.id, id));
  return id;
}

/** Cria a categoria com o escopo Benefícios, ou acrescenta o escopo à que já existe. */
async function categoriaDeBeneficios(nome: string, cor: CorDaCategoria) {
  const [existente] = await banco().select({ id: categoria.id }).from(categoria).where(eq(categoria.nome, nome)).limit(1);
  if (existente) {
    await banco()
      .update(categoria)
      .set({ escopos: sql`(select array_agg(distinct e) from unnest(array_append(${categoria.escopos}, 'beneficios'::escopo_categoria)) e)` })
      .where(eq(categoria.id, existente.id));
    return existente.id;
  }
  const [{ maior }] = (await banco().select({ maior: sql<number>`coalesce(max(${categoria.ordem}), 0)` }).from(categoria)) as [{ maior: number }];
  const [nova] = await banco()
    .insert(categoria)
    .values({ nome, cor, ordem: Number(maior) + 1, escopos: ["beneficios"] })
    .returning({ id: categoria.id });
  return nova!.id;
}

/** Datas e estado de cada cenário, a partir de hoje (no horário da Bahia). */
function periodo(cenario: Cenario, hoje: string) {
  const dia = (n: number) => somarDias(hoje, n);
  const base = { comecaEm: null as Date | null, venceEm: null as Date | null, estado: "publicado" as EstadoParceiro, arquivadoEm: null as Date | null };
  switch (cenario) {
    case "no_site":
      return { ...base, venceEm: vencimentoDoDia(dia(180)) };
    case "agendado":
      return { ...base, estado: "agendado" as const, comecaEm: inicioDoDia(dia(5)), venceEm: vencimentoDoDia(dia(365)) };
    case "vencendo":
      return { ...base, venceEm: vencimentoDoDia(dia(12)) };
    case "arquivado": {
      // Arquivado pela T06 ao vencer: a data do arquivamento é a do vencimento (E64).
      const venceEm = vencimentoDoDia(dia(-30));
      return { ...base, estado: "arquivado" as const, venceEm, arquivadoEm: venceEm };
    }
    case "vencido":
      // Venceu ontem e ainda está como Publicado: o site já não mostra; a varredura arquiva.
      return { ...base, venceEm: vencimentoDoDia(dia(-1)) };
  }
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Este comando é só para desenvolvimento e não roda com NODE_ENV=production.");
  }
  const [pessoa] = await banco()
    .select({ id: pessoaEquipe.id })
    .from(pessoaEquipe)
    .where(and(eq(pessoaEquipe.situacao, "ativa"), eq(pessoaEquipe.perfil, "ADM")))
    .limit(1);
  if (!pessoa) throw new Error("Não há ADM ativo. Rode antes pnpm criar-admin ou pnpm dev:pessoas-teste.");
  const quem: QuemDaEquipe = { tipo: "equipe", id: pessoa.id, perfil: "ADM" };

  const categorias = new Map<string, string>();
  for (const c of CATEGORIAS) categorias.set(c.nome, await categoriaDeBeneficios(c.nome, c.cor));

  const agora = new Date();
  const hoje = bahiaEmCampos(agora).data;
  const { fila } = filaEmMemoria();
  for (const p of PARCEIROS) {
    const logoMidiaId = await logoDeTeste(quem, p.nome, p.cor);
    const [existente] = await banco().select({ id: parceiro.id }).from(parceiro).where(eq(parceiro.nome, p.nome)).limit(1);
    // Novo: nasce como rascunho pelo caminho normal (com a Atividade); depois, as datas do cenário.
    const id =
      existente?.id ??
      (
        await salvarParceiro(
          {
            campos: {
              nome: p.nome,
              descricao: "",
              logoMidiaId: "",
              categoriaId: "",
              desconto: "",
              descontoNaoDivulgado: false,
              comoUsar: "",
              publico: p.publico,
              comecaEm: "",
              validoAte: "",
              enderecoOuSite: "",
            },
            modo: "rascunho",
          },
          { quem, fila },
        )
      ).id;
    const datas = periodo(p.cenario, hoje);
    const foiAoSite = p.cenario !== "agendado";
    await banco()
      .update(parceiro)
      .set({
        descricao: p.descricao,
        logoMidiaId,
        categoriaId: categorias.get(p.categoria)!,
        descontoPct: p.desconto,
        descontoNaoDivulgado: p.desconto === null,
        comoUsar: p.comoUsar,
        publico: p.publico,
        enderecoOuSite: null,
        ...datas,
        jaPublicado: foiAoSite,
        publicadoEm: foiAoSite ? agora : null,
        atualizadoPor: quem.id,
      })
      .where(eq(parceiro.id, id));
    await banco().delete(midiaUso).where(and(eq(midiaUso.donoTipo, "parceiro"), eq(midiaUso.donoId, id)));
    await banco().insert(midiaUso).values({ midiaId: logoMidiaId, donoTipo: "parceiro", donoId: id });
    console.log(`${existente ? "Atualizado" : "Criado"}: ${p.nome} (${p.cenario})`);
  }
  console.log("Pronto. Abra http://localhost:3000/painel/beneficios e http://localhost:3000/sindicato/beneficios.");
}

main()
  .catch((erro: unknown) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => fecharBanco());
