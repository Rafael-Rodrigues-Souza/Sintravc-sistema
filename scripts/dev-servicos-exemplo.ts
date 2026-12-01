import "./carregar-env";

import { and, eq } from "drizzle-orm";

import { banco, fecharBanco } from "@/lib/db";
import { pessoaEquipe, servico } from "@/lib/db/schema";
import type { QuemDaEquipe } from "@/lib/permissoes";
import type { CamposServico, Faixa } from "@/lib/servicos/regras";
import { salvarServico } from "@/lib/servicos/servicos";

// SÓ PARA DESENVOLVIMENTO (#81). Cadastra os 5 serviços do sindicato que eram texto fixo na página
// Benefícios (#19), com o marcador “[Conteúdo a definir pelo sindicato]” na descrição e no local: o
// conteúdo real vem do sindicato (D5). Os horários são só de exemplo, para ver o painel e o site.
// Se existir a pessoa de teste do Atendimento (atd@sintravc.local, do pnpm dev:pessoas-teste), ela
// vira responsável pelos dois salões, para conferir a visão do ATD.
//
// Rodar de novo não duplica nada: acha cada serviço pelo nome e volta os dados aos do exemplo.
//
// Uso: pnpm dev:servicos-exemplo

const A_DEFINIR = "[Conteúdo a definir pelo sindicato]";
const ATD_DE_TESTE = "atd@sintravc.local";

const semana = (faixas: [string, string][], dias = [1, 2, 3, 4, 5]): Faixa[] =>
  dias.flatMap((diaSemana) => faixas.map(([inicio, fim]) => ({ diaSemana, inicio, fim })));

const SERVICOS: (Omit<CamposServico, "responsaveisIds" | "descricao" | "local" | "abertoNoSite"> & { doAtd: boolean })[] = [
  { nome: "Assessoria jurídica", icone: "Scale", duracaoMin: 30, capacidade: 1, limiteMensal: null, indisponivel: false, horarios: semana([["14:00", "17:00"]], [3]), doAtd: false },
  { nome: "Marcação de exames", icone: "Stethoscope", duracaoMin: 20, capacidade: 1, limiteMensal: 1, indisponivel: true, horarios: [], doAtd: false },
  { nome: "Salão feminino", icone: "Scissors", duracaoMin: 45, capacidade: 1, limiteMensal: 2, indisponivel: false, horarios: semana([["08:00", "11:00"], ["14:00", "17:00"]]), doAtd: true },
  { nome: "Salão masculino", icone: "Scissors", duracaoMin: 30, capacidade: 1, limiteMensal: 2, indisponivel: false, horarios: semana([["08:00", "11:00"], ["14:00", "17:00"]]), doAtd: true },
  { nome: "Passe Livre", icone: "Bus", duracaoMin: 15, capacidade: 2, limiteMensal: null, indisponivel: false, horarios: semana([["08:00", "11:00"]]), doAtd: false },
];

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Este comando é só para desenvolvimento e não roda com NODE_ENV=production.");
  }
  const [adm] = await banco()
    .select({ id: pessoaEquipe.id })
    .from(pessoaEquipe)
    .where(and(eq(pessoaEquipe.situacao, "ativa"), eq(pessoaEquipe.perfil, "ADM")))
    .limit(1);
  if (!adm) throw new Error("Não há ADM ativo. Rode antes pnpm criar-admin ou pnpm dev:pessoas-teste.");
  const quem: QuemDaEquipe = { tipo: "equipe", id: adm.id, perfil: "ADM" };
  const [atd] = await banco()
    .select({ id: pessoaEquipe.id })
    .from(pessoaEquipe)
    .where(and(eq(pessoaEquipe.email, ATD_DE_TESTE), eq(pessoaEquipe.perfil, "ATD")));

  for (const { doAtd, ...dados } of SERVICOS) {
    const campos: CamposServico = {
      ...dados,
      descricao: A_DEFINIR,
      local: A_DEFINIR,
      abertoNoSite: true,
      responsaveisIds: doAtd && atd ? [atd.id] : [],
    };
    const [existente] = await banco().select({ id: servico.id }).from(servico).where(eq(servico.nome, dados.nome));
    await salvarServico({ id: existente?.id, campos }, { quem });
    console.log(`${existente ? "Atualizado" : "Criado"}: ${dados.nome}${dados.indisponivel ? " (indisponível)" : ""}`);
  }
  if (!atd) console.log(`Sem ${ATD_DE_TESTE}: rode pnpm dev:pessoas-teste para criar a pessoa do Atendimento e rode este comando de novo.`);
  console.log("Veja em http://localhost:3000/painel/servicos e em http://localhost:3000/sindicato/beneficios.");
}

main()
  .catch((erro: unknown) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => fecharBanco());
