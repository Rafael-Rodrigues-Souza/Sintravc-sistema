import { and, asc, eq, ilike, inArray, isNull, like, or, sql, type SQL } from "drizzle-orm";

import { registrarAtividade } from "@/lib/atividade";
import { banco, type Transacao } from "@/lib/db";
import { pessoaAtendida } from "@/lib/db/schema";
import { exigir, type QuemDaEquipe } from "@/lib/permissoes";

import { conferirPessoa, ErroPessoaAtendida, escaparLike, nomeParaBusca, soDigitos, type CamposPessoa, type DadosPessoa } from "./regras";

export type Deps = { quem: QuemDaEquipe };

const RECURSO = { tipo: "pessoa_atendida" } as const;

/** Campos comparados na edição (o titular de um dependente não muda depois de criado). */
const CAMPOS_EDITAVEIS = ["nome", "celular", "empresa", "matricula", "parentesco"] as const;

const ehViolacaoDeUnicidade = (erro: unknown): boolean =>
  typeof erro === "object" && erro !== null && ((erro as { code?: string }).code === "23505" || ehViolacaoDeUnicidade((erro as { cause?: unknown }).cause));

/** Confere os campos ou recusa com a frase e o campo. */
function conferido(campos: CamposPessoa): DadosPessoa {
  const conferencia = conferirPessoa(campos);
  if (!conferencia.ok) throw new ErroPessoaAtendida(conferencia.mensagem, conferencia.campo);
  return conferencia.dados;
}

async function conferirTitular(tx: Transacao, titularId: string) {
  const [titular] = await tx.select({ titularId: pessoaAtendida.titularId }).from(pessoaAtendida).where(eq(pessoaAtendida.id, titularId)).for("share");
  // Dependente de dependente não existe: o titular precisa ser titular.
  if (!titular || titular.titularId !== null) throw new ErroPessoaAtendida("Escolha como titular uma pessoa que não é dependente.", "titularId");
}

async function registrar(tx: Transacao, quem: QuemDaEquipe, alvo: { id: string; nome: string }, acao: "criar" | "editar", detalhe: Record<string, unknown>) {
  await registrarAtividade(tx, {
    ator: { tipo: "pessoa", id: quem.id },
    acao: `pessoa_atendida.${acao}`,
    area: "agenda",
    alvo: { tipo: "pessoa_atendida", id: alvo.id, rotulo: alvo.nome },
    detalhe,
  });
}

/**
 * Cadastra ou edita uma pessoa atendida (E67), com a Atividade na mesma transação. Na edição, a Atividade
 * leva o de/para só dos campos que mudaram; sem mudança, nada é gravado.
 */
export async function salvarPessoa(entrada: { id?: string; campos: CamposPessoa }, deps: Deps): Promise<{ id: string }> {
  exigir(deps.quem, entrada.id ? "editar" : "cadastrar", RECURSO);
  const id = entrada.id;

  try {
    return await banco().transaction(async (tx) => {
      if (!id) {
        const dados = conferido(entrada.campos);
        if (dados.titularId) await conferirTitular(tx, dados.titularId);
        const [nova] = await tx
          .insert(pessoaAtendida)
          .values({ ...dados, nomeBusca: nomeParaBusca(dados.nome), criadoPor: deps.quem.id, atualizadoPor: deps.quem.id })
          .returning({ id: pessoaAtendida.id });
        await registrar(tx, deps.quem, { id: nova!.id, nome: dados.nome }, "criar", dados.titularId ? { dependente_de: dados.titularId, parentesco: dados.parentesco } : {});
        return { id: nova!.id };
      }

      const [atual] = await tx.select().from(pessoaAtendida).where(eq(pessoaAtendida.id, id)).for("update");
      if (!atual) throw new ErroPessoaAtendida("Esta pessoa não está mais no cadastro. Atualize a página.");
      // O tipo (titular ou dependente) vem do que está gravado, não do pedido.
      const novo: DadosPessoa = conferido({ ...entrada.campos, titularId: atual.titularId });

      const mudou = Object.fromEntries(
        CAMPOS_EDITAVEIS.filter((campo) => atual[campo] !== novo[campo]).map((campo) => [campo, { de: atual[campo], para: novo[campo] }]),
      );
      if (Object.keys(mudou).length === 0) return { id: atual.id };

      await tx
        .update(pessoaAtendida)
        .set({ nome: novo.nome, nomeBusca: nomeParaBusca(novo.nome), celular: novo.celular, empresa: novo.empresa, matricula: novo.matricula, parentesco: novo.parentesco, atualizadoPor: deps.quem.id })
        .where(eq(pessoaAtendida.id, atual.id));
      await registrar(tx, deps.quem, { id: atual.id, nome: novo.nome }, "editar", mudou);
      return { id: atual.id };
    });
  } catch (erro) {
    if (ehViolacaoDeUnicidade(erro)) throw new ErroPessoaAtendida("Já existe uma pessoa cadastrada com essa matrícula. Busque por ela.", "matricula");
    throw erro;
  }
}

// --- Leituras -------------------------------------------------------------------------------

export type DependenteDaBusca = { id: string; nome: string; parentesco: string; celular: string | null };

export type PessoaDaBusca = {
  id: string;
  nome: string;
  celular: string | null;
  empresa: string | null;
  matricula: string | null;
  dependentes: DependenteDaBusca[];
};

type LinhaDaPessoa = typeof pessoaAtendida.$inferSelect;

/** O titular com os dependentes dele (da lista, os que apontam para ele), no formato da busca. */
function paraBusca(titular: LinhaDaPessoa, dependentes: LinhaDaPessoa[]): PessoaDaBusca {
  return {
    id: titular.id,
    nome: titular.nome,
    celular: titular.celular,
    empresa: titular.empresa,
    matricula: titular.matricula,
    dependentes: dependentes
      .filter((d) => d.titularId === titular.id)
      .map((d) => ({ id: d.id, nome: d.nome, parentesco: d.parentesco ?? "", celular: d.celular })),
  };
}

/** Até quantos titulares a busca devolve (proteção técnica da tela, não regra do sindicato). */
const MAXIMO_DA_BUSCA = 20;

/** Quantos dígitos o termo precisa ter para buscar pelo celular (menos que isso acha gente demais). */
const DIGITOS_MINIMOS_DO_CELULAR = 4;

/**
 * Busca no cadastro por nome (sem acento), pelos dígitos do celular ou pela matrícula (E67). Achando um
 * dependente, devolve o titular dele. Cada titular vem com todos os dependentes, para escolher “para quem”.
 * Termo vazio lista os titulares por nome (a aba Pessoas atendidas).
 */
export async function buscarPessoas(termo: string, deps: Deps): Promise<PessoaDaBusca[]> {
  exigir(deps.quem, "ver", RECURSO);
  const limpo = termo.trim();

  let filtro: SQL | undefined;
  if (limpo !== "") {
    const nome = nomeParaBusca(limpo);
    const digitos = soDigitos(limpo);
    const condicoes: SQL[] = [];
    // Cada palavra em qualquer parte do nome: "jose silva" acha "José Carlos da Silva".
    if (nome !== "") condicoes.push(and(...nome.split(" ").map((palavra) => like(pessoaAtendida.nomeBusca, `%${escaparLike(palavra)}%`)))!);
    if (digitos.length >= DIGITOS_MINIMOS_DO_CELULAR) condicoes.push(like(pessoaAtendida.celular, `%${escaparLike(digitos)}%`));
    condicoes.push(ilike(pessoaAtendida.matricula, escaparLike(limpo)));
    filtro = or(...condicoes);
  }

  // O titular de cada pessoa achada (ela mesma, se for titular).
  const achados = await banco()
    .selectDistinct({ titularId: sql<string>`coalesce(${pessoaAtendida.titularId}, ${pessoaAtendida.id})` })
    .from(pessoaAtendida)
    .where(filtro);
  const ids = achados.map((a) => a.titularId);
  if (limpo !== "" && ids.length === 0) return [];

  const titulares = await banco()
    .select()
    .from(pessoaAtendida)
    .where(and(isNull(pessoaAtendida.titularId), limpo === "" ? undefined : inArray(pessoaAtendida.id, ids)))
    .orderBy(asc(pessoaAtendida.nomeBusca), asc(pessoaAtendida.id))
    .limit(MAXIMO_DA_BUSCA);
  if (titulares.length === 0) return [];

  const dependentes = await banco()
    .select()
    .from(pessoaAtendida)
    .where(
      inArray(
        pessoaAtendida.titularId,
        titulares.map((t) => t.id),
      ),
    )
    .orderBy(asc(pessoaAtendida.nomeBusca), asc(pessoaAtendida.id));

  return titulares.map((t) => paraBusca(t, dependentes));
}

/**
 * Uma pessoa pelo id, com o titular e os dependentes, para abrir o Novo agendamento já com ela
 * (`?pessoa=<id>`). Se for dependente, volta o titular e `escolhida` aponta para o dependente.
 */
export async function pessoaPorId(id: string, deps: Deps): Promise<{ pessoa: PessoaDaBusca; escolhida: string } | null> {
  exigir(deps.quem, "ver", RECURSO);
  const [linha] = await banco().select({ id: pessoaAtendida.id, titularId: pessoaAtendida.titularId }).from(pessoaAtendida).where(eq(pessoaAtendida.id, id));
  if (!linha) return null;
  const titularId = linha.titularId ?? linha.id;
  const [titular] = await banco().select().from(pessoaAtendida).where(eq(pessoaAtendida.id, titularId));
  if (!titular) return null;
  const dependentes = await banco()
    .select()
    .from(pessoaAtendida)
    .where(eq(pessoaAtendida.titularId, titularId))
    .orderBy(asc(pessoaAtendida.nomeBusca), asc(pessoaAtendida.id));
  return { escolhida: linha.id, pessoa: paraBusca(titular, dependentes) };
}
