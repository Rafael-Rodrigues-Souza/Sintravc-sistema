import { consultar } from "./radio";
import { limparServicos, servicoNoBanco } from "./servicos";

/**
 * Ajudantes dos e2e da Agenda (E67). Os serviços terminam em `MARCA_AGENDA` e as pessoas atendidas
 * têm `MARCA_PESSOA` no nome: só eles são apagados, com os agendamentos (as chaves estrangeiras restringem).
 */
export const MARCA_AGENDA = " (agenda e2e)";
export const MARCA_PESSOA = "e2e-agenda";

export async function limparAgenda() {
  const servicos = `%${MARCA_AGENDA.replace(/[\%_]/g, "\$&")}`;
  const pessoas = `%${MARCA_PESSOA}%`;
  // Bloqueios dos serviços de teste (o bloqueio_servico cascateia; os agendamentos soltam o bloqueio_id).
  await consultar((sql) => sql`
    delete from bloqueio where id in (select bloqueio_id from bloqueio_servico where servico_id in (select id from servico where nome like ${servicos})) returning id`);
  await consultar((sql) => sql`
    delete from agendamento where servico_id in (select id from servico where nome like ${servicos})
      or pessoa_atendida_id in (select id from pessoa_atendida where nome like ${pessoas}) returning id`);
  await consultar((sql) => sql`delete from pessoa_atendida where titular_id in (select id from pessoa_atendida where nome like ${pessoas}) returning id`);
  await consultar((sql) => sql`delete from pessoa_atendida where nome like ${pessoas} returning id`);
  await limparServicos(MARCA_AGENDA);
}

/** Amanhã no calendário da Bahia ("2026-12-02"): sempre tem horário pela frente, a qualquer hora do teste. */
export function amanha(): string {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia" }).format(new Date());
  const [a, m, d] = hoje.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10);
}

/** "02/12": o dia como o campo de data do navegador mostra em pt-BR. */
export const diaNaTela = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/** Instante em UTC de um horário da Bahia (UTC−3, sem horário de verão). */
export const naBahia = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`);

/** Um serviço com horários todos os dias, das 6h às 22h, de 30 em 30 minutos. */
export async function servicoDaAgenda(nome: string, { responsaveis = [] as string[], capacidade = 1, limiteMensal = null as number | null, indisponivel = false } = {}) {
  const id = await servicoNoBanco({
    nome: `${nome}${MARCA_AGENDA}`,
    responsaveis,
    indisponivel,
    icone: "Scissors",
    horarios: [0, 1, 2, 3, 4, 5, 6].map((dia) => ({ dia, inicio: "06:00", fim: "22:00" })),
  });
  await consultar((sql) => sql`update servico set capacidade = ${capacidade}, limite_mensal = ${limiteMensal} where id = ${id} returning id`);
  return { id, nome: `${nome}${MARCA_AGENDA}` };
}

/** Uma pessoa atendida direto no banco (titular), para os testes que não são do cadastro. */
export async function pessoaNoBanco(nome: string, { matricula = null as string | null, celular = "77911112222" } = {}) {
  const [autor] = await consultar((sql) => sql<{ id: string }[]>`select id from pessoa_equipe where perfil = 'ADM' order by criado_em limit 1`);
  const completo = `${nome} ${MARCA_PESSOA}`;
  const [linha] = await consultar((sql) => sql<{ id: string }[]>`
    insert into pessoa_atendida (nome, nome_busca, celular, empresa, matricula, criado_por, atualizado_por)
    values (${completo}, ${completo.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()}, ${celular}, 'Viação e2e', ${matricula}, ${autor!.id}, ${autor!.id})
    returning id`);
  return { id: linha!.id, nome: completo };
}

/** Um agendamento já existente, gravado direto. Devolve o id. */
export async function agendamentoNoBanco(servicoId: string, pessoaId: string, inicio: Date, estado = "confirmado") {
  const [linha] = await consultar((sql) => sql<{ id: string }[]>`
    insert into agendamento (servico_id, pessoa_atendida_id, inicio, fim, estado, origem)
    values (${servicoId}, ${pessoaId}, ${inicio}, ${new Date(inicio.getTime() + 30 * 60_000)}, ${estado}, 'balcao') returning id`);
  return linha!.id;
}

/** O agendamento gravado, para conferir o resultado da tela (E68). */
export async function agendamentoPeloId(id: string) {
  const [linha] = await consultar((sql) => sql<
    { estado: string; inicio: Date; cancelado_por_tipo: string | null; motivo_cancelamento: string | null; mensagem_pessoa: string | null; presenca_por: string | null }[]
  >`select estado, inicio, cancelado_por_tipo, motivo_cancelamento, mensagem_pessoa, presenca_por from agendamento where id = ${id}`);
  return linha!;
}

/** Hoje no calendário da Bahia ("2026-12-03"). */
export function hoje(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia" }).format(new Date());
}

/** Os agendamentos de um serviço, para conferir o resultado da tela. */
export async function agendamentosDo(servicoId: string) {
  return consultar((sql) => sql<
    { id: string; pessoa: string; origem: string; estado: string; criado_por: string | null; excecao_limite: boolean; motivo_excecao: string | null; inicio: Date }[]
  >`select a.id, p.nome as pessoa, a.origem, a.estado, a.criado_por, a.excecao_limite, a.motivo_excecao, a.inicio
    from agendamento a join pessoa_atendida p on p.id = a.pessoa_atendida_id
    where a.servico_id = ${servicoId} order by a.id`);
}

/** Um dependente direto no banco, ligado a um titular de `pessoaNoBanco`. */
export async function dependenteNoBanco(titularId: string, nome: string, parentesco = "Filho") {
  const [autor] = await consultar((sql) => sql<{ id: string }[]>`select id from pessoa_equipe where perfil = 'ADM' order by criado_em limit 1`);
  const completo = `${nome} ${MARCA_PESSOA}`;
  const [linha] = await consultar((sql) => sql<{ id: string }[]>`
    insert into pessoa_atendida (nome, nome_busca, titular_id, parentesco, criado_por, atualizado_por)
    values (${completo}, ${completo.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()}, ${titularId}, ${parentesco}, ${autor!.id}, ${autor!.id})
    returning id`);
  return { id: linha!.id, nome: completo };
}

/** A linha gravada de uma pessoa atendida, pelo nome. */
export async function pessoaPeloNome(nome: string) {
  const [linha] = await consultar((sql) => sql<
    { id: string; celular: string | null; empresa: string | null; matricula: string | null; titular_id: string | null; parentesco: string | null }[]
  >`select id, celular, empresa, matricula, titular_id, parentesco from pessoa_atendida where nome = ${nome}`);
  return linha;
}

/** A Atividade de um alvo, na ordem em que foi gravada (id é uuidv7). */
export async function atividadesDoAlvo(id: string) {
  return consultar((sql) => sql<{ acao: string; detalhe: Record<string, unknown> }[]>`select acao, detalhe from atividade where alvo_id = ${id} order by id`);
}

/** Suspende a pessoa por faltas daqui até `dias` à frente (com uma falta de hoje cedo como origem, E68). */
export async function suspensaNoBanco(servicoId: string, pessoaId: string, dias = 15) {
  const falta = await agendamentoNoBanco(servicoId, pessoaId, naBahia(hoje(), "00:00"), "faltou");
  await consultar((sql) => sql`
    insert into suspensao (pessoa_atendida_id, inicio, fim, falta_agendamento_id)
    values (${pessoaId}, now(), now() + make_interval(days => ${dias}), ${falta}) returning id`);
}
