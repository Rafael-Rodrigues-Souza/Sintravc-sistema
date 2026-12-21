import { createHmac, timingSafeEqual } from "node:crypto";

import { APIError } from "better-auth/api";
import { parseCookies } from "better-auth/cookies";
import { and, eq, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";

import { registrarAtividade } from "@/lib/atividade";
import { banco } from "@/lib/db";
import { pessoaEquipe, verificacao } from "@/lib/db/schema";
import { enviarEmail, type Enviar } from "@/lib/email";
import { lerParametro } from "@/lib/parametros";

import { auth } from "./auth";
import { avisarContaBloqueada } from "./avisos";
import { quantosCodigosRestam } from "./codigos-recuperacao";
import { cookiesDe, PREFIXO_DESAFIO_GOOGLE } from "./cookies";
import { ipParaOLimite } from "./ip";
import { anotarErroDoIp, esperaDoIp } from "./limite-por-ip";
import { registrarEntrada } from "./registrar-entrada";

/**
 * Login da equipe (RN04, RN05; CA-US19.1 e 19.2). As rotas HTTP de login do Better Auth estão
 * desligadas (auth.ts). O outro caminho é o Google (./google.ts, E91), que também usa confirmarCodigo().
 *
 * 1. entrar(): e-mail e senha. Se estiverem certos, o Better Auth abre o desafio das duas etapas.
 * 2. confirmarCodigo(): o código do aplicativo autenticador ou um código de recuperação (RN49).
 *    Se estiver certo, cria a sessão.
 *
 * Senha errada e código errado contam juntos. Na 5ª tentativa errada, a conta fica bloqueada
 * por 15 minutos (valores do Parametro). Entrar, bloquear e desbloquear ficam na Atividade.
 * Cada tentativa é reservada antes da conferência: ao mesmo tempo, só passam as que cabem no
 * limite (#151, E92). Os erros também contam no limite do IP (limite-por-ip.ts).
 */
export type Resultado =
  | { tipo: "precisa_codigo"; cabecalhos: Headers }
  | { tipo: "entrou"; pessoaId: string; cabecalhos: Headers }
  /** Resposta única para e-mail inexistente, senha errada, pessoa inativa ou código errado. */
  | { tipo: "invalido" }
  | { tipo: "bloqueada"; ate: Date }
  /** Muitos erros desta conexão, em qualquer conta (E92): espere, sem conferir nada. */
  | { tipo: "limite_ip"; minutos: number }
  /** O desafio das duas etapas venceu (10 min) ou não existe: volte para o e-mail e a senha. */
  | { tipo: "desafio_vencido" }
  /**
   * Senha certa de quem teve as duas etapas redefinidas pelo ADM (E41): a sessão só serve para
   * ativá-las de novo (sessaoDaEquipe não abre o painel até lá).
   */
  | { tipo: "ativar_duas_etapas"; cabecalhos: Headers };

type Opcoes = {
  /** Cabeçalhos da requisição (cookies, IP, navegador). Nas server actions: await headers(). */
  cabecalhos?: Headers;
  /** Relógio das regras de bloqueio. Só os testes mudam. */
  agora?: Date;
  /** Envio do e-mail de conta bloqueada (M04). Só os testes mudam. */
  enviar?: Enviar;
};

type Pessoa = typeof pessoaEquipe.$inferSelect;

export async function entrar(
  dados: { email: string; senha: string },
  { cabecalhos = new Headers(), agora = new Date(), enviar = enviarEmail }: Opcoes = {},
): Promise<Resultado> {
  const ip = ipParaOLimite(cabecalhos);
  const espera = esperaDoIp(ip, agora);
  if (espera) return { tipo: "limite_ip", minutos: espera };

  const email = dados.email.trim();
  const [encontrada] = await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.email, email));
  if (!encontrada) {
    anotarErroDoIp(ip, agora);
    return { tipo: "invalido" };
  }

  const pessoa = await liberarSeOBloqueioVenceu(encontrada, agora);
  if (pessoa.bloqueadaAte && pessoa.bloqueadaAte > agora) return { tipo: "bloqueada", ate: pessoa.bloqueadaAte };

  // Pendente e desativada não entram.
  if (pessoa.situacao !== "ativa") {
    anotarErroDoIp(ip, agora);
    return { tipo: "invalido" };
  }

  const reserva = await reservarTentativa(pessoa.id, agora);
  if (reserva === undefined) return recusaSemConferir(pessoa.id, agora);
  try {
    const resposta = await auth().api.signInEmail({
      body: { email: pessoa.email, password: dados.senha },
      headers: cabecalhos,
      returnHeaders: true,
    });
    if (!pessoa.duasEtapasAtivas) {
      // Duas etapas redefinidas pelo ADM (E41): o plugin gera o segredo novo, como no convite.
      if ("twoFactorRedirect" in resposta.response) throw new Error("O Better Auth pediu duas etapas que estavam desligadas.");
      await auth().api.enableTwoFactor({
        body: { password: dados.senha, method: "totp" },
        headers: new Headers({ cookie: cookiesDe(resposta.headers) }),
      });
      await devolverTentativa(pessoa.id);
      return { tipo: "ativar_duas_etapas", cabecalhos: resposta.headers };
    }
    if (!("twoFactorRedirect" in resposta.response)) {
      throw new Error("O Better Auth criou a sessão sem pedir as duas etapas. Confira o plugin twoFactor.");
    }
    // Senha certa: a tentativa volta; o código ainda vai ser conferido.
    await devolverTentativa(pessoa.id);
    return { tipo: "precisa_codigo", cabecalhos: resposta.headers };
  } catch (erro) {
    if (codigoDoErro(erro) === "INVALID_EMAIL_OR_PASSWORD") {
      anotarErroDoIp(ip, agora);
      return bloquearSeChegouAoLimite(pessoa.id, reserva, { agora, cabecalhos, enviar });
    }
    await devolverTentativa(pessoa.id);
    throw erro;
  }
}

export async function confirmarCodigo(
  dados: {
    codigo: string;
    /**
     * "app": os 6 números do aplicativo autenticador (padrão).
     * "recuperacao": um código de recuperação de uso único, já no formato XXXXX-XXXXX
     * (normalizarCodigoRecuperacao). Conta na mesma contagem de tentativas (RN05, E36).
     */
    tipo?: "app" | "recuperacao";
  },
  { cabecalhos = new Headers(), agora = new Date(), enviar = enviarEmail }: Opcoes = {},
): Promise<Resultado> {
  const ip = ipParaOLimite(cabecalhos);
  const espera = esperaDoIp(ip, agora);
  if (espera) return { tipo: "limite_ip", minutos: espera };

  const desafio = await desafioEmAndamento(cabecalhos);
  if (!desafio) return { tipo: "desafio_vencido" };

  const [encontrada] = await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, desafio.pessoaId));
  if (!encontrada) return { tipo: "desafio_vencido" };
  const pessoa = await liberarSeOBloqueioVenceu(encontrada, agora);
  if (pessoa.bloqueadaAte && pessoa.bloqueadaAte > agora) return { tipo: "bloqueada", ate: pessoa.bloqueadaAte };
  if (pessoa.situacao !== "ativa") return { tipo: "invalido" };

  const reserva = await reservarTentativa(pessoa.id, agora);
  if (reserva === undefined) return recusaSemConferir(pessoa.id, agora);
  const recuperacao = dados.tipo === "recuperacao";
  let resposta;
  try {
    resposta = recuperacao
      ? await auth().api.verifyBackupCode({
          body: { code: dados.codigo },
          headers: cabecalhos,
          returnHeaders: true,
        })
      : await auth().api.verifyTOTP({
          body: { code: dados.codigo.replace(/\D/g, "") },
          headers: cabecalhos,
          returnHeaders: true,
        });
  } catch (erro) {
    const codigo = codigoDoErro(erro);
    if (codigo === "INVALID_CODE" || codigo === "INVALID_BACKUP_CODE") {
      anotarErroDoIp(ip, agora);
      return bloquearSeChegouAoLimite(pessoa.id, reserva, { agora, cabecalhos, enviar });
    }
    await devolverTentativa(pessoa.id);
    if (codigo === "INVALID_TWO_FACTOR_COOKIE" || codigo === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE") {
      return { tipo: "desafio_vencido" };
    }
    throw erro;
  }

  // O uso de código de recuperação fica na Atividade, com quantos ainda restam (US42).
  const metodo = recuperacao
    ? { metodo: "codigo_recuperacao", codigosRestantes: await contarCodigosSemFalhar(pessoa.id) }
    : { metodo: "aplicativo" };
  await banco().transaction(async (tx) => {
    await tx
      .update(pessoaEquipe)
      .set({ tentativasErradas: 0, ultimoAcesso: agora })
      .where(eq(pessoaEquipe.id, pessoa.id));
    // A primeira etapa só é anotada quando não foi a senha (E91).
    const detalhe = desafio.peloGoogle ? { ...metodo, primeiraEtapa: "google" } : metodo;
    await registrarEntrada(tx, pessoa, { cabecalhos, agora, detalhe });
  });

  return { tipo: "entrou", pessoaId: pessoa.id, cabecalhos: resposta.headers };
}

/**
 * Reserva uma tentativa antes de conferir a senha ou o código (RN05, E92): soma 1 só se a conta
 * não está bloqueada e ainda cabe no limite. Devolve a contagem com esta tentativa, ou undefined se
 * não coube (bloqueada, ou outras tentativas ao mesmo tempo já ocupam o limite).
 */
async function reservarTentativa(pessoaId: string, agora: Date): Promise<number | undefined> {
  const limite = await lerParametro("equipe.tentativas_login");
  const [linha] = await banco()
    .update(pessoaEquipe)
    .set({ tentativasErradas: sql`${pessoaEquipe.tentativasErradas} + 1` })
    .where(
      and(
        eq(pessoaEquipe.id, pessoaId),
        lt(pessoaEquipe.tentativasErradas, limite),
        or(isNull(pessoaEquipe.bloqueadaAte), lte(pessoaEquipe.bloqueadaAte, agora)),
      ),
    )
    .returning({ tentativas: pessoaEquipe.tentativasErradas });
  return linha?.tentativas;
}

/** A tentativa reservada não era erro (senha certa ou falha do sistema): volta. */
async function devolverTentativa(pessoaId: string) {
  await banco()
    .update(pessoaEquipe)
    .set({ tentativasErradas: sql`greatest(${pessoaEquipe.tentativasErradas} - 1, 0)` })
    .where(eq(pessoaEquipe.id, pessoaId));
}

/** Sem vaga para conferir: bloqueada, ou o limite está ocupado por tentativas ao mesmo tempo. */
async function recusaSemConferir(pessoaId: string, agora: Date): Promise<Resultado> {
  const [pessoa] = await banco().select({ ate: pessoaEquipe.bloqueadaAte }).from(pessoaEquipe).where(eq(pessoaEquipe.id, pessoaId));
  return pessoa?.ate && pessoa.ate > agora ? { tipo: "bloqueada", ate: pessoa.ate } : { tipo: "invalido" };
}

/**
 * A tentativa reservada era um erro. Só a que chega ao limite bloqueia: ao mesmo tempo, um
 * bloqueio e um e-mail só.
 */
async function bloquearSeChegouAoLimite(
  pessoaId: string,
  tentativas: number,
  { agora, cabecalhos, enviar }: Required<Opcoes>,
): Promise<Resultado> {
  const limite = await lerParametro("equipe.tentativas_login");
  if (tentativas < limite) return { tipo: "invalido" };
  return bloquear(pessoaId, { agora, cabecalhos, enviar });
}

/**
 * Uma tentativa errada a mais. Na última permitida, bloqueia (RN05) e, depois de gravar, avisa por
 * e-mail a pessoa e os administradores gerais (M04, CA-US19.4). A reativação das duas etapas
 * (E41) usa a mesma contagem para o código errado.
 */
export async function registrarErro(
  pessoaId: string,
  { agora, cabecalhos, enviar }: Required<Opcoes>,
): Promise<Resultado> {
  const limite = await lerParametro("equipe.tentativas_login");
  const [pessoa] = await banco()
    .update(pessoaEquipe)
    .set({ tentativasErradas: sql`${pessoaEquipe.tentativasErradas} + 1` })
    .where(eq(pessoaEquipe.id, pessoaId))
    .returning({ tentativas: pessoaEquipe.tentativasErradas });
  if (!pessoa || pessoa.tentativas !== limite) return { tipo: "invalido" };
  return bloquear(pessoaId, { agora, cabecalhos, enviar });
}

/** Bloqueia (RN05) e, depois de gravar, avisa por e-mail a pessoa e os administradores gerais (M04). */
async function bloquear(pessoaId: string, { agora, cabecalhos, enviar }: Required<Opcoes>): Promise<Resultado> {
  const minutos = await lerParametro("equipe.bloqueio_minutos");

  const resultado = await banco().transaction(async (tx) => {
    const [pessoa] = await tx.select().from(pessoaEquipe).where(eq(pessoaEquipe.id, pessoaId));
    if (!pessoa) return { tipo: "invalido" } as const;

    const ate = new Date(agora.getTime() + minutos * 60_000);
    await tx.update(pessoaEquipe).set({ bloqueadaAte: ate }).where(eq(pessoaEquipe.id, pessoaId));
    await registrarAtividade(tx, {
      ator: { tipo: "sistema" },
      acao: "acesso.bloquear",
      area: "acesso",
      alvo: { tipo: "pessoa_equipe", id: pessoa.id, rotulo: pessoa.nome },
      detalhe: { tentativas: pessoa.tentativasErradas, ate: ate.toISOString() },
    });
    return { tipo: "bloqueada", ate, pessoa } as const;
  });
  if (resultado.tipo !== "bloqueada") return resultado;

  // Fora da transação: o bloqueio já vale, mesmo que o e-mail falhe.
  await avisarContaBloqueada(resultado.pessoa, {
    tentativas: resultado.pessoa.tentativasErradas,
    minutos,
    agora,
    navegador: cabecalhos.get("user-agent"),
    enviar,
  });
  return { tipo: "bloqueada", ate: resultado.ate };
}

/** Se o bloqueio já venceu, libera a conta, zera a contagem e registra o desbloqueio. */
export async function liberarSeOBloqueioVenceu(pessoa: Pessoa, agora: Date): Promise<Pessoa> {
  if (!pessoa.bloqueadaAte || pessoa.bloqueadaAte > agora) return pessoa;

  return banco().transaction(async (tx) => {
    const [liberada] = await tx
      .update(pessoaEquipe)
      .set({ bloqueadaAte: null, tentativasErradas: 0 })
      // Só quem ainda está bloqueada: duas requisições ao mesmo tempo registram um desbloqueio só.
      .where(
        and(
          eq(pessoaEquipe.id, pessoa.id),
          isNotNull(pessoaEquipe.bloqueadaAte),
          lte(pessoaEquipe.bloqueadaAte, agora),
        ),
      )
      .returning();
    if (!liberada) return pessoa;

    await registrarAtividade(tx, {
      ator: { tipo: "sistema" },
      acao: "acesso.desbloquear",
      area: "acesso",
      alvo: { tipo: "pessoa_equipe", id: pessoa.id, rotulo: pessoa.nome },
      detalhe: { motivo: "fim do prazo de bloqueio", bloqueadaAte: pessoa.bloqueadaAte?.toISOString() },
    });
    return liberada;
  });
}

/**
 * Quantos códigos de recuperação restam, só para a Atividade. O código já foi gasto e o login
 * já foi aceito: se a contagem falhar, a pessoa entra mesmo assim, a Atividade fica com null e
 * o erro vai para o log.
 */
async function contarCodigosSemFalhar(pessoaId: string): Promise<number | null> {
  try {
    return await quantosCodigosRestam(pessoaId);
  } catch (erro) {
    console.error("Não consegui contar os códigos de recuperação restantes:", erro);
    return null;
  }
}

/**
 * De quem é o desafio das duas etapas em andamento. O cookie assinado do Better Auth guarda o
 * identificador de uma linha da tabela verificacao, cujo valor é o id da pessoa.
 *
 * Lê o mesmo cookie que o Better Auth confere em verifyTOTP (o nome muda em https) e confere a
 * assinatura: a pessoa contada, bloqueada e registrada é a do código conferido (#151, E92).
 */
async function desafioEmAndamento(cabecalhos: Headers): Promise<{ pessoaId: string; peloGoogle: boolean } | undefined> {
  const contexto = await auth().$context;
  const assinado = parseCookies(cabecalhos.get("cookie") ?? "").get(contexto.createAuthCookie("two_factor").name);
  const identificador = assinado && valorAssinado(decodeURIComponent(assinado), contexto.secret);
  if (!identificador) return undefined;

  const [linha] = await banco()
    .select({ valor: verificacao.valor, expiraEm: verificacao.expiraEm })
    .from(verificacao)
    .where(eq(verificacao.identificador, identificador));
  if (!linha || linha.expiraEm <= new Date()) return undefined;
  return { pessoaId: linha.valor, peloGoogle: identificador.startsWith(PREFIXO_DESAFIO_GOOGLE) };
}

/** O valor de um cookie assinado como o Better Auth assina (HMAC-SHA256), ou undefined se a assinatura não confere. */
function valorAssinado(cookie: string, segredo: string): string | undefined {
  const ponto = cookie.lastIndexOf(".");
  if (ponto < 1) return undefined;
  const valor = cookie.slice(0, ponto);
  const recebida = Buffer.from(cookie.slice(ponto + 1), "base64");
  const esperada = createHmac("sha256", segredo).update(valor).digest();
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada) ? valor : undefined;
}

function codigoDoErro(erro: unknown): string | undefined {
  if (erro instanceof APIError) {
    const corpo = erro.body as { code?: string } | undefined;
    return corpo?.code;
  }
  return undefined;
}
