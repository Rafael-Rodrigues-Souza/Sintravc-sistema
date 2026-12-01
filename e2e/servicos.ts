import { consultar } from "./radio";

/**
 * Ajudantes dos e2e de Serviços (E66). Cada spec marca o nome dos seus serviços com um final próprio
 * (`MARCA_SERVICOS`, `MARCA_SITE`) e apaga só os que têm essa marca, para não mexer nos serviços de
 * outro spec rodando ao mesmo tempo. A Chamada que apontava para um deles volta ao destino Benefícios
 * (a chave estrangeira restringe).
 */
export const MARCA_SERVICOS = " e2e";
export const MARCA_SITE = " (site e2e)";

export async function limparServicos(marca: string) {
  const padrao = `%${marca.replace(/[\%_]/g, "\$&")}`;
  await consultar((sql) => sql`
    update destaque_home set servico_id = null, destino = 'beneficios'
    where servico_id in (select id from servico where nome like ${padrao}) returning id`);
  await consultar((sql) => sql`delete from servico where nome like ${padrao} returning id`);
}

type Faixa = { dia: number; inicio: string; fim: string };

/** Um serviço direto no banco, para os testes que não são do formulário. */
export async function servicoNoBanco({
  nome,
  abertoNoSite = true,
  indisponivel = false,
  responsaveis = [],
  horarios = [],
  local = null,
  descricao = null,
  icone = "Scale",
}: {
  nome: string;
  abertoNoSite?: boolean;
  indisponivel?: boolean;
  /** Ids das pessoas (perfil Atendimento). */
  responsaveis?: string[];
  horarios?: Faixa[];
  local?: string | null;
  descricao?: string | null;
  icone?: string;
}): Promise<string> {
  const [adm] = await consultar((sql) => sql<{ id: string }[]>`select id from pessoa_equipe where perfil = 'ADM' order by criado_em limit 1`);
  const [linha] = await consultar((sql) => sql<{ id: string }[]>`
    insert into servico (nome, descricao, icone, duracao_min, capacidade, local, aberto_no_site, indisponivel, criado_por, atualizado_por)
    values (${nome}, ${descricao}, ${icone}, 30, 1, ${local}, ${abertoNoSite}, ${indisponivel}, ${adm!.id}, ${adm!.id})
    returning id`);
  const id = linha!.id;
  for (const f of horarios) {
    await consultar((sql) => sql`insert into servico_horario (servico_id, dia_semana, inicio, fim) values (${id}, ${f.dia}, ${f.inicio}, ${f.fim}) returning id`);
  }
  for (const pessoaId of responsaveis) {
    await consultar((sql) => sql`insert into servico_responsavel (servico_id, pessoa_id) values (${id}, ${pessoaId}) returning servico_id`);
  }
  return id;
}

/** O serviço gravado, para conferir o resultado da tela. */
export async function servicoPeloNome(nome: string) {
  const [s] = await consultar((sql) => sql<
    { id: string; aberto_no_site: boolean; indisponivel: boolean; duracao_min: number; local: string | null; icone: string; limite_mensal: number | null }[]
  >`select id, aberto_no_site, indisponivel, duracao_min, local, icone, limite_mensal from servico where nome = ${nome}`);
  if (!s) return null;
  const faixas = await consultar((sql) => sql<{ dia_semana: number; inicio: string; fim: string }[]>`
    select dia_semana, inicio::text, fim::text from servico_horario where servico_id = ${s.id} order by dia_semana, inicio`);
  const responsaveis = await consultar((sql) => sql<{ pessoa_id: string }[]>`
    select pessoa_id from servico_responsavel where servico_id = ${s.id} order by pessoa_id`);
  return { ...s, faixas: faixas.map((f) => `${f.dia_semana} ${f.inicio.slice(0, 5)}-${f.fim.slice(0, 5)}`), responsaveis: responsaveis.map((r) => r.pessoa_id) };
}
