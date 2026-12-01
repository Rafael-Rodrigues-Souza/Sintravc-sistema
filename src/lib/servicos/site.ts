import { asc, eq, inArray, or, sql } from "drizzle-orm";

import { banco } from "@/lib/db";
import { servico, servicoHorario } from "@/lib/db/schema";

import { normalizarHora, resumoDosHorarios, type Faixa, type IconeDeServico } from "./regras";

/** O serviço como o cartão de Benefícios mostra (E66). */
export type ServicoDoSite = {
  id: string;
  nome: string;
  descricao: string | null;
  icone: IconeDeServico;
  local: string | null;
  /** "Seg a sex · 8h às 12h e 14h às 17h", um item por grupo de dias. */
  horarios: string[];
  indisponivel: boolean;
};

/** Os serviços com “Aparece no site” ligado, por nome (E66). O indisponível vem junto, com o selo. */
export async function servicosDoSite(): Promise<ServicoDoSite[]> {
  const linhas = await banco()
    .select({
      id: servico.id,
      nome: servico.nome,
      descricao: servico.descricao,
      icone: servico.icone,
      local: servico.local,
      indisponivel: servico.indisponivel,
    })
    .from(servico)
    .where(eq(servico.abertoNoSite, true))
    .orderBy(asc(sql`lower(${servico.nome})`), asc(servico.id));
  if (linhas.length === 0) return [];
  const faixas = await banco()
    .select()
    .from(servicoHorario)
    .where(
      inArray(
        servicoHorario.servicoId,
        linhas.map((l) => l.id),
      ),
    );
  const porServico = new Map<string, Faixa[]>();
  for (const f of faixas) {
    const faixa = { diaSemana: f.diaSemana, inicio: normalizarHora(f.inicio) ?? f.inicio, fim: normalizarHora(f.fim) ?? f.fim };
    porServico.set(f.servicoId, [...(porServico.get(f.servicoId) ?? []), faixa]);
  }
  return linhas.map((l) => ({
    ...l,
    icone: l.icone as IconeDeServico,
    horarios: resumoDosHorarios(porServico.get(l.id) ?? []),
  }));
}

/** Quais destes serviços aparecem no site: a Chamada da Home para um serviço (E66). */
export async function servicosNoSite(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const linhas = await banco()
    .select({ id: servico.id, abertoNoSite: servico.abertoNoSite })
    .from(servico)
    .where(inArray(servico.id, ids));
  return new Set(linhas.filter((l) => l.abertoNoSite).map((l) => l.id));
}

/** Um serviço na janela da Chamada. */
export type ServicoDaChamada = { id: string; nome: string; noSite: boolean };

/**
 * Os serviços que a janela da Chamada oferece: os que aparecem no site, mais os que alguma Chamada já
 * aponta (mesmo fora do site, para a janela dizer o nome e avisar), em ordem de nome. Como os parceiros (E64).
 */
export async function servicosParaAChamada(idsUsados: string[]): Promise<ServicoDaChamada[]> {
  const noSite = eq(servico.abertoNoSite, true);
  const linhas = await banco()
    .select({ id: servico.id, nome: servico.nome, noSite: servico.abertoNoSite })
    .from(servico)
    .where(idsUsados.length ? or(noSite, inArray(servico.id, idsUsados)) : noSite)
    .orderBy(asc(sql`lower(${servico.nome})`), asc(servico.id));
  return linhas;
}
