import { randomInt } from "node:crypto";

import { symmetricDecrypt, symmetricEncrypt } from "better-auth/crypto";

import { lerParametro } from "@/lib/parametros";

import { auth } from "./auth";
import { registroDuasEtapas } from "./duas-etapas";

/**
 * Gera os códigos de recuperação da pessoa (RN49) e troca os que ela tinha: os antigos deixam de valer.
 *
 * O plugin twoFactor gera os códigos com uma quantidade fixa na configuração, e a função de
 * geração dele não pode ler o banco. Por isso geramos aqui, com a quantidade do Parametro
 * equipe.codigos_recuperacao, com a mesma criptografia do plugin (E36, E37).
 * O plugin continua conferindo os códigos no login (verifyBackupCode).
 *
 * Os códigos em claro só existem no retorno desta função: mostre uma vez e esqueça.
 *
 * Formato XXXXX-XXXXX, só com maiúsculas e algarismos que não se confundem (sem 0/O, 1/I/L):
 * a pessoa vai ler no papel e digitar no celular. São 10 caracteres de 31 possíveis (~49 bits).
 */
const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function novoCodigo() {
  const bruto = Array.from({ length: 10 }, () => ALFABETO[randomInt(ALFABETO.length)]).join("");
  return `${bruto.slice(0, 5)}-${bruto.slice(5)}`;
}

export async function gerarCodigosRecuperacao(pessoaId: string): Promise<string[]> {
  const { contexto, registro } = await registroDuasEtapas(pessoaId);
  if (!registro) throw new Error("A pessoa ainda não configurou as duas etapas: não há onde guardar os códigos.");

  const { lista, criptografados } = await criarCodigosRecuperacao();
  await contexto.adapter.update({
    model: "twoFactor",
    where: [{ field: "id", value: registro.id }],
    update: { backupCodes: criptografados },
  });
  return lista;
}

/** Cria os códigos, sem gravar: em claro, para mostrar uma vez, e criptografados, para o banco. */
export async function criarCodigosRecuperacao(): Promise<{ lista: string[]; criptografados: string }> {
  const quantidade = await lerParametro("equipe.codigos_recuperacao");
  const codigos = new Set<string>();
  while (codigos.size < quantidade) codigos.add(novoCodigo());
  const lista = [...codigos];
  const { secretConfig } = await auth().$context;
  return { lista, criptografados: await symmetricEncrypt({ key: secretConfig, data: JSON.stringify(lista) }) };
}

/** Quantos códigos de recuperação a pessoa ainda pode usar (para a Atividade). */
export async function quantosCodigosRestam(pessoaId: string): Promise<number> {
  return (await codigosQueRestam(pessoaId)).length;
}

/** O código de recuperação vale? Só confere, sem gastar (E98): no login, quem confere e gasta é o plugin. */
export async function codigoDeRecuperacaoVale(pessoaId: string, codigo: string): Promise<boolean> {
  return (await codigosQueRestam(pessoaId)).includes(codigo);
}

async function codigosQueRestam(pessoaId: string): Promise<unknown[]> {
  const contexto = await auth().$context;
  const registro = await contexto.adapter.findOne<{ backupCodes: string }>({
    model: "twoFactor",
    where: [{ field: "userId", value: pessoaId }],
  });
  if (!registro?.backupCodes) return [];
  const lista: unknown = JSON.parse(await symmetricDecrypt({ key: contexto.secretConfig, data: registro.backupCodes }));
  return Array.isArray(lista) ? lista : [];
}
