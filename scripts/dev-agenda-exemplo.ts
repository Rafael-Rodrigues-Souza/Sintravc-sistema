import "./carregar-env";

import { and, eq, like } from "drizzle-orm";

import { agendar, ErroAgenda } from "@/lib/agenda/agendar";
import { horariosLivres } from "@/lib/agenda/leitura";
import { hojeNaBahia } from "@/lib/agenda/regras";
import { somarDias } from "@/lib/datas";
import { banco, fecharBanco } from "@/lib/db";
import { pessoaAtendida, pessoaEquipe, servico } from "@/lib/db/schema";
import { salvarPessoa } from "@/lib/pessoas-atendidas/pessoas";
import type { QuemDaEquipe } from "@/lib/permissoes";

// SÓ PARA DESENVOLVIMENTO (#82). Cadastra pessoas atendidas de exemplo (com “(exemplo)” no nome e
// celulares fictícios, sem dados reais) e marca alguns atendimentos nos próximos dias, para ver a Agenda.
// Precisa dos serviços (pnpm dev:servicos-exemplo) e da recepção (recepcao@sintravc.local, do
// pnpm dev:pessoas-teste), que fica como quem marcou.
//
// Rodar de novo não duplica as pessoas (acha pelo nome) e só marca o que ainda cabe.
//
// Uso: pnpm dev:agenda-exemplo

const RECEPCAO = "recepcao@sintravc.local";

const PESSOAS = [
  { nome: "José Carlos (exemplo)", celular: "77900000001", empresa: "Viação de exemplo", matricula: "EX0001", dependentes: [{ nome: "Lucas Carlos (exemplo)", parentesco: "Filho" }] },
  { nome: "Marta Ferreira (exemplo)", celular: "77900000002", empresa: "Transporte de exemplo", matricula: "EX0002", dependentes: [] },
  { nome: "Gilson Araújo (exemplo)", celular: "77900000003", empresa: "Viação de exemplo", matricula: "", dependentes: [] },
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
  console.log("Veja em http://localhost:3000/painel/agenda (entre como recepcao@sintravc.local ou atd@sintravc.local).");
}

main()
  .catch((erro: unknown) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => fecharBanco());
