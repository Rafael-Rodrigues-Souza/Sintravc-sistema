/**
 * T07, às 07h00 da Bahia (E74): grava no sino as tarefas da Visão geral, menos a de agendado hoje, só
 * para pessoas ativas que podem corrigir. O rascunho parado vai só para o autor. A chave é pela
 * situação, não pelo dia: o mesmo aviso não se repete toda manhã (ajuste do Rafael na #23).
 */
import { eq } from "drizzle-orm";

import { editorDo } from "@/lib/conteudos/editor";
import { rotuloDoConteudo } from "@/lib/conteudos/tipo-do-conteudo";
import { bahiaEmCampos, diaEmNumeros, semanaIso } from "@/lib/datas";
import { banco } from "@/lib/db";
import { notificacaoEquipe, pessoaEquipe } from "@/lib/db/schema";
import { textoDoPrazo, validoAteEmTexto } from "@/lib/parceiros/regras";
import { type QuemDaEquipe } from "@/lib/permissoes";
import { contagem } from "@/lib/textos";

import { levantarSituacoes, MIDIA_SEM_ALT, parceiroNoPainel, podeCuidarDasParcerias, situacoesQuePodeCorrigir, textoDaVigencia } from "./tarefas";

type Aviso = typeof notificacaoEquipe.$inferInsert;

export async function avisarTarefasDoDia({ agora = new Date() }: { agora?: Date } = {}): Promise<{ avisos: number }> {
  const pessoas: QuemDaEquipe[] = (
    await banco().select({ id: pessoaEquipe.id, perfil: pessoaEquipe.perfil }).from(pessoaEquipe).where(eq(pessoaEquipe.situacao, "ativa"))
  ).map((p) => ({ tipo: "equipe", id: p.id, perfil: p.perfil }));
  // As parcerias são lidas em nome de alguém que pode cuidar delas; sem essa pessoa, ninguém seria avisado.
  const todas = await levantarSituacoes(agora, pessoas.find(podeCuidarDasParcerias) ?? null);
  const semana = semanaIso(bahiaEmCampos(agora).data);

  const avisos: Aviso[] = [];
  for (const quem of pessoas) {
    const s = situacoesQuePodeCorrigir(quem, todas);
    for (const d of s.documentos) {
      avisos.push({
        pessoaId: quem.id,
        tipo: "visao_geral.vigencia",
        texto: `${rotuloDoConteudo(d.tipo, d.titulo)} ${textoDaVigencia(d.dias)} (até ${diaEmNumeros(d.vigenciaFim)}). Atualize o documento ou arquive-o.`,
        link: editorDo(d.tipo, d.id),
        chave: `vigencia:${d.id}:${d.vigenciaFim}:${quem.id}`,
      });
    }
    for (const r of s.rascunhos) {
      if (r.autorId !== quem.id) continue; // o aviso do rascunho vai só para o autor
      avisos.push({
        pessoaId: quem.id,
        tipo: "visao_geral.rascunho_parado",
        texto: `O rascunho “${rotuloDoConteudo(r.tipo, r.titulo)}” está parado há mais de ${s.diasParado} dias. Termine, agende ou exclua.`,
        link: editorDo(r.tipo, r.id),
        chave: `rascunho:${r.id}:${r.atualizadoEm.toISOString()}:${quem.id}`,
      });
    }
    if (s.imagensSemAlt > 0) {
      avisos.push({
        pessoaId: quem.id,
        tipo: "visao_geral.imagens_sem_alt",
        texto: `${contagem(s.imagensSemAlt, "imagem está", "imagens estão")} sem texto alternativo. Corrija na Mídia para melhorar a acessibilidade.`,
        link: MIDIA_SEM_ALT,
        chave: `midia.sem_alt:${semana}:${quem.id}`,
      });
    }
    for (const p of s.parceiros) {
      avisos.push({
        pessoaId: quem.id,
        tipo: "visao_geral.parceiro_vencendo",
        texto: `A parceria “${p.nome}” ${textoDoPrazo(p.dias)} (válida até ${validoAteEmTexto(p.venceEm)}).`,
        link: parceiroNoPainel(p.id),
        chave: `parceiro:${p.id}:${p.venceEm.toISOString()}:${quem.id}`,
      });
    }
  }

  if (avisos.length === 0) return { avisos: 0 };
  const gravados = await banco().insert(notificacaoEquipe).values(avisos).onConflictDoNothing().returning({ id: notificacaoEquipe.id });
  return { avisos: gravados.length };
}
