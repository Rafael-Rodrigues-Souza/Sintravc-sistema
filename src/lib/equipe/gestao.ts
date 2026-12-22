import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";

import { enviarSemFalhar } from "@/lib/acesso/avisos";
import { encerrarDesafios } from "@/lib/acesso/desafios";
import { armazenamentoS3, type Armazenamento } from "@/lib/armazenamento";
import { pedirNovaSenha } from "@/lib/acesso/nova-senha";
import { registrarAtividade } from "@/lib/atividade";
import { quandoNaBahia } from "@/lib/datas";
import { banco, type Transacao } from "@/lib/db";
import { convite, duasEtapas, pessoaEquipe, servico, servicoResponsavel, sessao, tokenSenha } from "@/lib/db/schema";
import { enviarEmail, type Enviar } from "@/lib/email";
import { mensagemDuasEtapasRedefinidas } from "@/lib/email/modelos";
import { lerParametro } from "@/lib/parametros";
import { apagarFotoSemFalhar } from "@/lib/perfil/gravar";
import { entraSoComGoogle, FASE_ATUAL, NOME_DO_PERFIL, PERFIS, perfisConvidaveis, type Perfil } from "@/lib/permissoes";

import { acoesDaSituacao, esquemaDoNome, MOTIVO_EQUIPE_MAXIMO, type AcaoDaPessoa, type SituacaoDaPessoa } from "./regras";

/**
 * O Administrador geral gerencia a equipe (RF76, US43, E41): editar o acesso, desativar, reativar,
 * redefinir as duas etapas, enviar o link de nova senha e cancelar o convite. A permissão
 * (pode(..., { tipo: "equipe" })) é conferida na server action; aqui ficam as regras: a situação
 * de quem recebe a ação, ninguém age sobre si mesmo e o mínimo de administradores gerais (RN50).
 */

/** Erro esperado: a mensagem vai direto para a tela. `campo` diz onde mostrar no formulário. */
export class ErroEquipe extends Error {
  constructor(
    mensagem: string,
    readonly campo: "nome" | "perfil" | "motivo" | "geral" = "geral",
  ) {
    super(mensagem);
    this.name = "ErroEquipe";
  }
}

/** Quem faz a ação: o ADM logado. */
export type QuemGerencia = { id: string; nome: string; perfil: Perfil };

type Pessoa = typeof pessoaEquipe.$inferSelect;


function conferirMotivo(motivo: string, mensagemVazio: string): string {
  const limpo = motivo.trim();
  if (!limpo) throw new ErroEquipe(mensagemVazio, "motivo");
  if (limpo.length > MOTIVO_EQUIPE_MAXIMO) {
    throw new ErroEquipe(`O motivo pode ter até ${MOTIVO_EQUIPE_MAXIMO} caracteres.`, "motivo");
  }
  return limpo;
}

/** Por que a ação não vale agora: a situação mudou desde que a lista foi aberta. */
const MENSAGEM_SITUACAO: Record<SituacaoDaPessoa, string> = {
  ativa: "Esta ação não vale para quem está com o acesso ativo. Atualize a página.",
  pendente: "Esta ação não vale para quem ainda não aceitou o convite. Atualize a página.",
  desativada: "Esta ação não vale para quem está com o acesso desativado. Atualize a página.",
};

/** Ninguém age sobre o próprio acesso, para não se trancar fora (E41). */
export function recusarOProprioAcesso(pessoaId: string, quem: { id: string }): void {
  if (pessoaId === quem.id) throw new ErroEquipe("Você não pode fazer esta ação no seu próprio acesso.");
}

/**
 * Trava a linha da pessoa e confere a situação. Os ADMs ativos, quando a ação precisa deles, já
 * foram travados antes (travarAdmsAtivos), sempre nessa ordem, para duas ações cruzadas não
 * travarem uma à outra.
 */
async function travarPessoa(tx: Transacao, pessoaId: string, quem: QuemGerencia, acao: AcaoDaPessoa): Promise<Pessoa> {
  recusarOProprioAcesso(pessoaId, quem);
  const [pessoa] = await tx.select().from(pessoaEquipe).where(eq(pessoaEquipe.id, pessoaId)).for("update");
  if (!pessoa) throw new ErroEquipe("Esta pessoa não está mais na equipe. Atualize a página.");
  if (!acoesDaSituacao(pessoa.situacao).includes(acao)) throw new ErroEquipe(MENSAGEM_SITUACAO[pessoa.situacao]);
  return pessoa;
}

/** Trava os administradores gerais ativos, por id, e devolve os nomes. Vem antes de travar a pessoa. */
async function travarAdmsAtivos(tx: Transacao) {
  return tx
    .select({ id: pessoaEquipe.id, nome: pessoaEquipe.nome })
    .from(pessoaEquipe)
    .where(and(eq(pessoaEquipe.perfil, "ADM"), eq(pessoaEquipe.situacao, "ativa")))
    .orderBy(asc(pessoaEquipe.id))
    .for("update");
}

/** RN50: o painel nunca fica com menos administradores gerais ativos que o mínimo do Parametro. */
async function exigirMinimoDeAdms(adms: { id: string }[], pessoa: Pessoa, verbo: string) {
  if (pessoa.perfil !== "ADM" || pessoa.situacao !== "ativa") return;
  const minimo = await lerParametro("equipe.minimo_adm_ativos");
  if (adms.filter((a) => a.id !== pessoa.id).length < minimo) {
    throw new ErroEquipe(mensagemMinimoDeAdms(minimo, verbo));
  }
}

export function mensagemMinimoDeAdms(minimo: number, verbo: string) {
  return `O painel precisa ter sempre pelo menos ${minimo} administradores gerais ativos. Para ${verbo}, dê antes o perfil Administrador geral a outra pessoa.`;
}

/** Tira a pessoa dos serviços de que é responsável (RN19) e devolve os nomes, por ordem. */
async function sairDosServicos(tx: Transacao, pessoaId: string): Promise<string[]> {
  const linhas = await tx
    .select({ nome: servico.nome })
    .from(servicoResponsavel)
    .innerJoin(servico, eq(servico.id, servicoResponsavel.servicoId))
    .where(eq(servicoResponsavel.pessoaId, pessoaId))
    .orderBy(asc(servico.nome));
  if (linhas.length > 0) await tx.delete(servicoResponsavel).where(eq(servicoResponsavel.pessoaId, pessoaId));
  return linhas.map((l) => l.nome);
}

const alvo = (pessoa: Pessoa) => ({ tipo: "pessoa_equipe", id: pessoa.id, rotulo: pessoa.nome });
const ator = (quem: QuemGerencia) => ({ tipo: "pessoa", id: quem.id }) as const;

// --- Editar acesso ---------------------------------------------------------------

const esquemaEdicao = z.object({
  nome: esquemaDoNome(),
  perfil: z.enum(PERFIS, { error: "Escolha o perfil." }),
});

/**
 * Editar acesso (RF51, E41): nome e perfil. O e-mail não muda (é o login). Quem deixa o perfil
 * Atendimento sai dos serviços. Quem deixa de ser administrador geral conta na RN50. Quem passa a um
 * perfil de administração sai do painel e entra de novo, com o código (E91).
 */
export async function editarAcesso(
  pessoaId: string,
  pedido: { nome: string; perfil: string },
  { quem, fase = FASE_ATUAL }: { quem: QuemGerencia; fase?: number },
): Promise<{ mudou: boolean; servicosRemovidos: string[] }> {
  const validado = esquemaEdicao.safeParse(pedido);
  if (!validado.success) {
    const problema = validado.error.issues[0]!;
    throw new ErroEquipe(problema.message, problema.path[0] === "perfil" ? "perfil" : "nome");
  }
  const { nome, perfil } = validado.data;
  if (!perfisConvidaveis(fase).includes(perfil)) {
    throw new ErroEquipe(`O perfil ${NOME_DO_PERFIL[perfil]} ainda não está disponível no painel.`, "perfil");
  }

  return banco().transaction(async (tx) => {
    const adms = await travarAdmsAtivos(tx);
    const pessoa = await travarPessoa(tx, pessoaId, quem, "editar");
    const antes: Record<string, string> = {};
    const depois: Record<string, string> = {};
    if (pessoa.nome !== nome) {
      antes.nome = pessoa.nome;
      depois.nome = nome;
    }
    if (pessoa.perfil !== perfil) {
      antes.perfil = pessoa.perfil;
      depois.perfil = perfil;
    }
    if (Object.keys(depois).length === 0) return { mudou: false, servicosRemovidos: [] };

    if (perfil !== "ADM") await exigirMinimoDeAdms(adms, pessoa, `mudar o perfil de ${pessoa.nome}`);
    const servicosRemovidos = pessoa.perfil === "ATD" && perfil !== "ATD" ? await sairDosServicos(tx, pessoa.id) : [];

    await tx.update(pessoaEquipe).set({ nome, perfil }).where(eq(pessoaEquipe.id, pessoa.id));
    // Quem entrou só com o Google não vira administrador sem digitar o código: entra de novo (E91).
    if (entraSoComGoogle(pessoa.perfil) && !entraSoComGoogle(perfil)) await tx.delete(sessao).where(eq(sessao.pessoaId, pessoa.id));
    await registrarAtividade(tx, {
      ator: ator(quem),
      acao: "equipe.editar",
      area: "equipe",
      alvo: { ...alvo(pessoa), rotulo: nome },
      detalhe: { antes, depois, ...(servicosRemovidos.length > 0 && { servicosRemovidos }) },
    });
    return { mudou: true, servicosRemovidos };
  });
}

// --- Desativar e reativar ----------------------------------------------------------

/**
 * Desativar acesso (RF76, N5): a pessoa sai na hora (as sessões acabam), sai dos serviços e o
 * histórico fica. As duas etapas e a senha ficam guardadas para quando for reativada (E41).
 */
export async function desativarAcesso(
  pessoaId: string,
  pedido: { motivo: string },
  { quem, armazenamento = armazenamentoS3 }: { quem: QuemGerencia; armazenamento?: Armazenamento },
): Promise<{ servicosRemovidos: string[] }> {
  const motivo = conferirMotivo(pedido.motivo, "Escreva o motivo para desativar.");
  const { servicosRemovidos, fotoAntiga } = await banco().transaction(async (tx) => {
    const adms = await travarAdmsAtivos(tx);
    const pessoa = await travarPessoa(tx, pessoaId, quem, "desativar");
    await exigirMinimoDeAdms(adms, pessoa, `desativar o acesso de ${pessoa.nome}`);

    const servicosRemovidos = await sairDosServicos(tx, pessoa.id);
    // A foto de perfil é dado pessoal e sai junto (LGPD, E78); quem voltar envia de novo.
    await tx.update(pessoaEquipe).set({ situacao: "desativada", imagem: null }).where(eq(pessoaEquipe.id, pessoa.id));
    await tx.delete(sessao).where(eq(sessao.pessoaId, pessoa.id));
    await encerrarDesafios(tx, pessoa.id);
    // Um link de nova senha ainda aberto não volta a valer se a pessoa for reativada.
    const agora = new Date();
    await tx
      .update(tokenSenha)
      .set({ expiraEm: agora })
      .where(and(eq(tokenSenha.sujeito, "equipe"), eq(tokenSenha.sujeitoId, pessoa.id), isNull(tokenSenha.usadoEm), gt(tokenSenha.expiraEm, agora)));

    await registrarAtividade(tx, {
      ator: ator(quem),
      acao: "equipe.desativar",
      area: "equipe",
      alvo: alvo(pessoa),
      motivo,
      detalhe: {
        perfil: pessoa.perfil,
        ...(servicosRemovidos.length > 0 && { servicosRemovidos }),
        ...(pessoa.imagem && { fotoApagada: true }),
      },
    });
    return { servicosRemovidos, fotoAntiga: pessoa.imagem };
  });
  if (fotoAntiga) await apagarFotoSemFalhar(armazenamento, fotoAntiga);
  return { servicosRemovidos };
}

/**
 * Reativar acesso (E41): volta a entrar com a senha e as duas etapas de antes. Não volta para os
 * serviços de que saiu: o ADM marca de novo em Serviços.
 */
export async function reativarAcesso(pessoaId: string, { quem }: { quem: QuemGerencia }): Promise<void> {
  await banco().transaction(async (tx) => {
    const pessoa = await travarPessoa(tx, pessoaId, quem, "reativar");
    await tx
      .update(pessoaEquipe)
      .set({ situacao: "ativa", tentativasErradas: 0, bloqueadaAte: null })
      .where(eq(pessoaEquipe.id, pessoa.id));
    await registrarAtividade(tx, {
      ator: ator(quem),
      acao: "equipe.reativar",
      area: "equipe",
      alvo: alvo(pessoa),
      detalhe: { perfil: pessoa.perfil },
    });
  });
}

// --- Duas etapas e nova senha --------------------------------------------------------

/**
 * Redefinir duas etapas (RN49, CA-US43.1): o segredo e os códigos de recuperação deixam de valer,
 * as sessões acabam e a pessoa ativa de novo no próximo login (E41). Depois de gravar, o M05.
 */
export async function redefinirDuasEtapas(
  pessoaId: string,
  pedido: { motivo: string },
  { quem, enviar = enviarEmail, urlSite, agora = new Date() }: { quem: QuemGerencia; enviar?: Enviar; urlSite: string; agora?: Date },
): Promise<void> {
  const motivo = conferirMotivo(pedido.motivo, "Escreva o motivo para redefinir.");
  const pessoa = await banco().transaction(async (tx) => {
    const pessoa = await travarPessoa(tx, pessoaId, quem, "redefinir_duas_etapas");
    await tx.delete(duasEtapas).where(eq(duasEtapas.pessoaId, pessoa.id));
    await tx.update(pessoaEquipe).set({ duasEtapasAtivas: false }).where(eq(pessoaEquipe.id, pessoa.id));
    await tx.delete(sessao).where(eq(sessao.pessoaId, pessoa.id));
    await encerrarDesafios(tx, pessoa.id);
    await registrarAtividade(tx, {
      ator: ator(quem),
      acao: "equipe.redefinir_duas_etapas",
      area: "equipe",
      alvo: alvo(pessoa),
      motivo,
    });
    return pessoa;
  });

  // Fora da transação: a redefinição vale mesmo que o e-mail falhe (E21, E38).
  try {
    const mensagem = await mensagemDuasEtapasRedefinidas(pessoa.email, {
      email: pessoa.email,
      quem: `${quem.nome} (${NOME_DO_PERFIL[quem.perfil]})`,
      quando: quandoNaBahia(agora),
      motivo,
      urlSite,
    });
    await enviarSemFalhar(enviar, [mensagem], "duas etapas redefinidas");
  } catch (erro) {
    console.error("Não consegui preparar o e-mail de duas etapas redefinidas:", erro);
  }
}

/**
 * Enviar link para nova senha (RF76): o mesmo link de 1 h do "Esqueci minha senha", com o ADM
 * na Atividade. Aqui, ao contrário da tela pública, a resposta diz o que aconteceu.
 */
export async function enviarLinkDeNovaSenha(
  pessoaId: string,
  { quem, urlSite, enviar }: { quem: QuemGerencia; urlSite: string; enviar?: Enviar },
): Promise<void> {
  const pessoa = await banco().transaction((tx) => travarPessoa(tx, pessoaId, quem, "nova_senha"));

  const resultado = await pedirNovaSenha({ email: pessoa.email }, { urlSite, enviar, quem: { id: quem.id } });
  if (resultado === "aguarde") {
    throw new ErroEquipe("Um link foi enviado há menos de 1 minuto. Espere um pouco antes de enviar outro.");
  }
  if (resultado === "falhou") throw new ErroEquipe("Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos.");
  if (resultado !== "enviado") throw new ErroEquipe("Este acesso não está mais ativo. Atualize a página.");
}

// --- Convite --------------------------------------------------------------------------

/**
 * Cancelar convite (P11): a pessoa pendente nunca entrou e é apagada, com os convites e o que o
 * aceite começou (conta, duas etapas, sessões). Sai dos serviços antes. O e-mail fica livre.
 */
export async function cancelarConvite(pessoaId: string, { quem }: { quem: QuemGerencia }): Promise<{ servicosRemovidos: string[] }> {
  return banco().transaction(async (tx) => {
    const pessoa = await travarPessoa(tx, pessoaId, quem, "cancelar_convite");
    const servicosRemovidos = await sairDosServicos(tx, pessoa.id);
    await tx.delete(convite).where(eq(convite.pessoaId, pessoa.id));
    await tx.delete(pessoaEquipe).where(eq(pessoaEquipe.id, pessoa.id));
    await registrarAtividade(tx, {
      ator: ator(quem),
      acao: "convite.cancelar",
      area: "equipe",
      alvo: alvo(pessoa),
      detalhe: { email: pessoa.email, perfil: pessoa.perfil, ...(servicosRemovidos.length > 0 && { servicosRemovidos }) },
    });
    return { servicosRemovidos };
  });
}

/** Os serviços de que cada pessoa é responsável, por nome (para as confirmações da tela). */
export async function servicosPorPessoa(): Promise<Map<string, string[]>> {
  const linhas = await banco()
    .select({ pessoaId: servicoResponsavel.pessoaId, nome: servico.nome })
    .from(servicoResponsavel)
    .innerJoin(servico, eq(servico.id, servicoResponsavel.servicoId))
    .orderBy(asc(servico.nome));
  const mapa = new Map<string, string[]>();
  for (const { pessoaId, nome } of linhas) mapa.set(pessoaId, [...(mapa.get(pessoaId) ?? []), nome]);
  return mapa;
}
