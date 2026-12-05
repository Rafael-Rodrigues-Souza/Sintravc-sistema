import "./carregar-env";

import { and, eq, inArray, like } from "drizzle-orm";

import { agendar, ErroAgenda } from "@/lib/agenda/agendar";
import { bloquearHorario } from "@/lib/agenda/bloqueios";
import { marcarPendentes } from "@/lib/agenda/pendentes";
import { registrarAtividade } from "@/lib/atividade";
import { horariosLivres } from "@/lib/agenda/leitura";
import { diaDaSemana, hojeNaBahia } from "@/lib/agenda/regras";
import { bahiaParaUtc, somarDias } from "@/lib/datas";
import { banco, fecharBanco } from "@/lib/db";
import { agendamento, bloqueio, pessoaAtendida, pessoaEquipe, servico } from "@/lib/db/schema";
import { salvarPessoa } from "@/lib/pessoas-atendidas/pessoas";
import type { QuemDaEquipe } from "@/lib/permissoes";

// SÓ PARA DESENVOLVIMENTO (#82). Cadastra pessoas atendidas de exemplo (com “(exemplo)” no nome e
// celulares fictícios, sem dados reais) e marca alguns atendimentos nos próximos dias, para ver a Agenda.
// Precisa dos serviços (pnpm dev:servicos-exemplo) e da recepção (recepcao@sintravc.local, do
// pnpm dev:pessoas-teste), que fica como quem marcou.
//
// Dia a dia (#83): atendimentos de hoje que já começaram (para registrar a presença), um Pendente de registro
// de ontem, uma falta neste mês para o Gilson (a próxima falta suspende) e um bloqueio de horário num dia útil, daqui a 3 dias ou mais.
//
// Relatórios (#84): o mês passado e este mês até ontem, nos dias úteis, com concluídos, faltas, cancelados pela
// equipe e por bloqueio e uma exceção ao limite, para mais pessoas de exemplo. Gravados direto, sem Atividade
// (é só para ver os números). Roda uma vez (enquanto não houver concluído de exemplo no mês passado).
//
// Rodar de novo não duplica as pessoas (acha pelo nome) e só marca o que ainda cabe. A parte do dia a dia
// só roda uma vez (enquanto as pessoas de exemplo não tiverem falta).
//
// Uso: pnpm dev:agenda-exemplo

const RECEPCAO = "recepcao@sintravc.local";

const PESSOAS = [
  { nome: "José Carlos (exemplo)", celular: "77900000001", empresa: "Viação de exemplo", matricula: "EX0001", dependentes: [{ nome: "Lucas Carlos (exemplo)", parentesco: "Filho" }] },
  { nome: "Marta Ferreira (exemplo)", celular: "77900000002", empresa: "Transporte de exemplo", matricula: "EX0002", dependentes: [] },
  { nome: "Gilson Araújo (exemplo)", celular: "77900000003", empresa: "Viação de exemplo", matricula: "", dependentes: [] },
];

/** Mais pessoas de exemplo, só para os Relatórios terem variedade (celulares fictícios). */
const PESSOAS_DO_RELATORIO = [
  "Ana Paula (exemplo)",
  "Bruno Santos (exemplo)",
  "Carla Mendes (exemplo)",
  "Diego Rocha (exemplo)",
  "Elaine Souza (exemplo)",
  "Fábio Lima (exemplo)",
  "Graça Oliveira (exemplo)",
  "Conceição Prates (exemplo)",
];

/** Em que serviços marcar e quantos. */
const MARCAR: { servico: string; quantos: number }[] = [
  { servico: "Salão feminino", quantos: 2 },
  { servico: "Salão masculino", quantos: 2 },
  { servico: "Passe Livre", quantos: 1 },
];

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Este comando é só para desenvolvimento e não roda com NODE_ENV=production.");
  }
  const [recepcao] = await banco()
    .select({ id: pessoaEquipe.id })
    .from(pessoaEquipe)
    .where(and(eq(pessoaEquipe.email, RECEPCAO), eq(pessoaEquipe.perfil, "ADM_ATD")));
  if (!recepcao) throw new Error(`Não há ${RECEPCAO}. Rode antes pnpm dev:pessoas-teste.`);
  const quem: QuemDaEquipe = { tipo: "equipe", id: recepcao.id, perfil: "ADM_ATD" };

  const ids: string[] = [];
  for (const p of PESSOAS) {
    const [existente] = await banco().select({ id: pessoaAtendida.id }).from(pessoaAtendida).where(eq(pessoaAtendida.nome, p.nome));
    const titularId = existente?.id ?? (await salvarPessoa({ campos: { nome: p.nome, celular: p.celular, empresa: p.empresa, matricula: p.matricula, titularId: null, parentesco: "" } }, { quem })).id;
    ids.push(titularId);
    for (const d of p.dependentes) {
      const [dep] = await banco().select({ id: pessoaAtendida.id }).from(pessoaAtendida).where(eq(pessoaAtendida.nome, d.nome));
      if (!dep) await salvarPessoa({ campos: { nome: d.nome, celular: "", empresa: "", matricula: "", titularId, parentesco: d.parentesco } }, { quem });
    }
    console.log(`${existente ? "Já existe" : "Cadastro novo"}: ${p.nome}`);
  }

  const hoje = hojeNaBahia(new Date());
  let pessoa = 0;
  for (const { servico: nome, quantos } of MARCAR) {
    const [encontrado] = await banco().select({ id: servico.id }).from(servico).where(like(servico.nome, nome));
    if (!encontrado) {
      console.log(`Sem o serviço ${nome}: rode pnpm dev:servicos-exemplo.`);
      continue;
    }
    let marcados = 0;
    for (let d = 0; d < 7 && marcados < quantos; d++) {
      const { horarios } = await horariosLivres({ servicoId: encontrado.id, dia: somarDias(hoje, d) }, { quem });
      for (const h of horarios.slice(0, quantos - marcados)) {
        try {
          await agendar({ servicoId: encontrado.id, pessoaAtendidaId: ids[pessoa % ids.length]!, inicio: h.inicio, origem: pessoa % 2 ? "telefone" : "balcao" }, { quem });
          marcados++;
          pessoa++;
        } catch (erro) {
          // A pessoa já tem horário no serviço ou o limite estourou: tenta a próxima.
          if (!(erro instanceof ErroAgenda)) throw erro;
          pessoa++;
        }
      }
    }
    console.log(`${nome}: ${marcados} marcado(s).`);
  }
  await diaADia(quem, ids, hoje);
  await relatorios(quem, ids, hoje);
  console.log("Veja em http://localhost:3000/painel/agenda (entre como recepcao@sintravc.local ou atd@sintravc.local).");
}

/** Grava direto um atendimento no passado (agendar() só aceita horários futuros), com a Atividade. */
async function noPassado(quem: QuemDaEquipe, servicoId: string, pessoaId: string, inicio: Date, estado: "confirmado" | "faltou" = "confirmado") {
  await banco().transaction(async (tx) => {
    const [novo] = await tx
      .insert(agendamento)
      .values({
        servicoId,
        pessoaAtendidaId: pessoaId,
        inicio,
        fim: new Date(inicio.getTime() + 30 * 60_000),
        estado,
        origem: "balcao",
        criadoPor: quem.id,
        ...(estado === "faltou" ? { presencaPor: quem.id, presencaEm: inicio } : {}),
      })
      .returning({ id: agendamento.id });
    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: quem.id },
      acao: "agendamento.criar",
      area: "agenda",
      alvo: { tipo: "agendamento", id: novo!.id, rotulo: "Exemplo" },
      detalhe: { origem: "balcao", excecao_limite: false, exemplo: true },
    });
  });
}

async function diaADia(quem: QuemDaEquipe, ids: string[], hoje: string) {
  const inicioDeHoje = bahiaParaUtc(hoje, "00:00")!;
  // A falta de exemplo marca que esta parte já rodou.
  const [jaTem] = await banco()
    .select({ id: agendamento.id })
    .from(agendamento)
    .where(and(inArray(agendamento.pessoaAtendidaId, ids), eq(agendamento.estado, "faltou")))
    .limit(1);
  if (jaTem) {
    console.log("Dia a dia: já criado antes.");
    return;
  }
  const servicos = await banco().select({ id: servico.id, nome: servico.nome }).from(servico);
  const porNome = (nome: string) => servicos.find((s) => s.nome === nome);
  const feminino = porNome("Salão feminino");
  const masculino = porNome("Salão masculino");
  const passe = porNome("Passe Livre");
  if (!feminino || !masculino || !passe) return console.log("Dia a dia: faltam serviços (rode pnpm dev:servicos-exemplo).");

  // Hoje, já começados: aparecem com Atendido · Faltou no detalhe. Horários antes de agora (no mínimo 00h30).
  const agora = new Date();
  const ha = (minutos: number) => new Date(Math.max(inicioDeHoje.getTime() + 30 * 60_000, agora.getTime() - minutos * 60_000));
  await noPassado(quem, feminino.id, ids[1]!, ha(90));
  await noPassado(quem, masculino.id, ids[2]!, ha(60));
  // Uma falta do Gilson neste mês (no dia 1, ou hoje cedo se hoje é dia 1): a próxima falta suspende.
  const dia1 = `${hoje.slice(0, 8)}01`;
  await noPassado(quem, passe.id, ids[2]!, dia1 === hoje ? ha(180) : bahiaParaUtc(dia1, "09:00")!, "faltou");
  // Ontem, sem presença: vira Pendente de registro (como a T12 faz às 23h59).
  const ontem = somarDias(hoje, -1);
  await noPassado(quem, feminino.id, ids[0]!, bahiaParaUtc(ontem, "10:00")!);
  await marcarPendentes({ agora: bahiaParaUtc(ontem, "23:59")! });
  console.log("Dia a dia: 2 atendimentos de hoje para registrar presença, 1 pendente de ontem e 1 falta do Gilson no mês.");

  const [bloqueado] = await banco().select({ id: bloqueio.id }).from(bloqueio).where(eq(bloqueio.motivo, "Manutenção do salão (exemplo)"));
  if (!bloqueado) {
    // Daqui a 3 dias, pulando sábado e domingo.
    let dia = somarDias(hoje, 3);
    while ([0, 6].includes(diaDaSemana(dia))) dia = somarDias(dia, 1);
    const r = await bloquearHorario({ servicoIds: [masculino.id], de: dia, ate: dia, diaInteiro: false, faixaInicio: "14:00", faixaFim: "16:00", motivo: "Manutenção do salão (exemplo)" }, { quem });
    console.log(`Bloqueio: Salão masculino em ${dia}, das 14h às 16h (${r.cancelados.length} cancelado(s)).`);
  }
}

async function relatorios(quem: QuemDaEquipe, ids: string[], hoje: string) {
  const [ano, mes] = hoje.split("-").map(Number) as [number, number];
  const mesPassado = mes === 1 ? `${ano - 1}-12-01` : `${ano}-${String(mes - 1).padStart(2, "0")}-01`;
  const [jaTem] = await banco()
    .select({ id: agendamento.id })
    .from(agendamento)
    .where(and(inArray(agendamento.pessoaAtendidaId, ids), eq(agendamento.estado, "concluido"), eq(agendamento.motivoExcecao, "Exemplo do relatório")))
    .limit(1);
  if (jaTem) return console.log("Relatórios: já criados antes.");

  const pessoas = [...ids];
  for (const [i, nome] of PESSOAS_DO_RELATORIO.entries()) {
    const [existente] = await banco().select({ id: pessoaAtendida.id }).from(pessoaAtendida).where(eq(pessoaAtendida.nome, nome));
    const celular = `779000001${String(i).padStart(2, "0")}`;
    pessoas.push(existente?.id ?? (await salvarPessoa({ campos: { nome, celular, empresa: "Viação de exemplo", matricula: `EX01${String(i).padStart(2, "0")}`, titularId: null, parentesco: "" } }, { quem })).id);
  }
  const servicos = (await banco().select({ id: servico.id, nome: servico.nome, indisponivel: servico.indisponivel }).from(servico)).filter((s) => !s.indisponivel);
  if (servicos.length === 0) return console.log("Relatórios: sem serviços (rode pnpm dev:servicos-exemplo).");

  const linhas: (typeof agendamento.$inferInsert)[] = [];
  let n = 0;
  for (let dia = mesPassado; dia < hoje; dia = somarDias(dia, 1)) {
    if ([0, 6].includes(diaDaSemana(dia))) continue;
    for (const [s, srv] of servicos.entries()) {
      const quantos = 2 + ((n + s) % 4);
      for (let k = 0; k < quantos; k++, n++) {
        const inicio = bahiaParaUtc(dia, `${String(8 + k).padStart(2, "0")}:${k % 2 ? "30" : "00"}`)!;
        const sorteio = n % 17;
        const estado = sorteio === 0 || sorteio === 9 ? "faltou" : sorteio === 5 || sorteio === 13 ? "cancelado" : "concluido";
        const base = { servicoId: srv.id, pessoaAtendidaId: pessoas[n % pessoas.length]!, inicio, fim: new Date(inicio.getTime() + 30 * 60_000), estado, origem: n % 3 ? "balcao" : "telefone", criadoPor: quem.id } as const;
        linhas.push({
          ...base,
          ...(estado === "cancelado"
            ? { canceladoPorTipo: sorteio === 13 ? "bloqueio" : "equipe", canceladoPor: sorteio === 13 ? null : quem.id, canceladoEm: inicio, motivoCancelamento: sorteio === 13 ? "Manutenção (exemplo)" : "A pessoa pediu (exemplo)" }
            : { presencaPor: quem.id, presencaEm: inicio }),
          ...(n % 41 === 7 ? { excecaoLimite: true, motivoExcecao: "Exemplo do relatório" } : {}),
        });
      }
    }
  }
  // Marca de que esta parte rodou (o primeiro concluído de uma pessoa de exemplo leva a exceção).
  const primeiro = linhas.find((l) => l.estado === "concluido" && ids.includes(l.pessoaAtendidaId));
  if (primeiro) Object.assign(primeiro, { excecaoLimite: true, motivoExcecao: "Exemplo do relatório" });
  for (let i = 0; i < linhas.length; i += 500) await banco().insert(agendamento).values(linhas.slice(i, i + 500));
  console.log(`Relatórios: ${linhas.length} atendimentos de ${mesPassado} até ontem. Veja em http://localhost:3000/painel/agenda/relatorios.`);
}

main()
  .catch((erro: unknown) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => fecharBanco());
