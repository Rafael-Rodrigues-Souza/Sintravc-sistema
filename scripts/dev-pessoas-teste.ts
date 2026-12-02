import "./carregar-env";

import { parseArgs } from "node:util";

import { inArray, or, sql } from "drizzle-orm";
import QRCode from "qrcode";

import { criarPessoaDeTeste, type PessoaDeTeste } from "@/lib/acesso/pessoas-de-teste";
import { banco, fecharBanco } from "@/lib/db";
import { agendamento, pessoaAtendida, pessoaEquipe, servicoResponsavel } from "@/lib/db/schema";

// SÓ PARA DESENVOLVIMENTO. Cria um Administrador geral, uma pessoa da Comunicação, uma do
// Atendimento (#81) e uma do ADM Atendimento, a recepção (#82), com senha conhecida e as duas etapas
// ativas, para entrar no painel à mão antes do aceite do convite (#5). O primeiro ADM de verdade nasce pelo pnpm criar-admin (E33).
// Sem --recriar, cria só as que faltam (quem já existe continua com o mesmo segredo).
// Com --so <e-mail>, vale só para essa pessoa: --recriar --so recepcao@sintravc.local troca só o
// segredo da recepção, e as outras continuam como estão no aplicativo autenticador.
//
// Uso: pnpm dev:pessoas-teste [--recriar] [--so <e-mail>]
const SENHA = "Sintravc2026teste";
const PESSOAS = [
  { nome: "Ana Admin (teste)", email: "adm@sintravc.local", perfil: "ADM" as const },
  { nome: "Carlos Comunicação (teste)", email: "com@sintravc.local", perfil: "COM" as const },
  { nome: "Ana Lima Atendimento (teste)", email: "atd@sintravc.local", perfil: "ATD" as const },
  { nome: "Rita Recepção (teste)", email: "recepcao@sintravc.local", perfil: "ADM_ATD" as const },
];

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Este comando é só para desenvolvimento e não roda com NODE_ENV=production.");
  }
  const { values } = parseArgs({ options: { recriar: { type: "boolean", default: false }, so: { type: "string" } } });
  const escolhidas = values.so ? PESSOAS.filter((p) => p.email === values.so!.trim().toLowerCase()) : PESSOAS;
  if (escolhidas.length === 0) throw new Error(`--so precisa ser um destes e-mails: ${PESSOAS.map((p) => p.email).join(", ")}.`);
  const emails = escolhidas.map((p) => p.email);

  const existentes = await banco()
    .select({ email: pessoaEquipe.email })
    .from(pessoaEquipe)
    .where(inArray(pessoaEquipe.email, emails));
  const jaExistem = new Set(existentes.map((e) => e.email.toLowerCase()));
  if (values.recriar && existentes.length > 0) {
    // Apaga a pessoa; sessões, senha e duas etapas vão junto (cascade). A Atividade fica. Antes, tira
    // a pessoa do Atendimento dos serviços (rode pnpm dev:servicos-exemplo de novo para voltar).
    const ids = (await banco().select({ id: pessoaEquipe.id }).from(pessoaEquipe).where(inArray(pessoaEquipe.email, emails))).map((p) => p.id);
    await banco().delete(servicoResponsavel).where(inArray(servicoResponsavel.pessoaId, ids));
    // A agenda de exemplo (#82) aponta para quem marcou e cadastrou: sai junto (rode pnpm dev:agenda-exemplo de novo).
    const pessoas = (await banco().select({ id: pessoaAtendida.id }).from(pessoaAtendida).where(inArray(pessoaAtendida.criadoPor, ids))).map((p) => p.id);
    await banco().delete(agendamento).where(or(inArray(agendamento.criadoPor, ids), pessoas.length ? inArray(agendamento.pessoaAtendidaId, pessoas) : undefined));
    if (pessoas.length) {
      await banco().delete(pessoaAtendida).where(inArray(pessoaAtendida.titularId, pessoas));
      await banco().delete(pessoaAtendida).where(inArray(pessoaAtendida.id, pessoas));
    }
    await banco().update(pessoaAtendida).set({ atualizadoPor: sql`criado_por` }).where(inArray(pessoaAtendida.atualizadoPor, ids));
    await banco().delete(pessoaEquipe).where(inArray(pessoaEquipe.email, emails));
    jaExistem.clear();
  }
  const faltam = escolhidas.filter((p) => !jaExistem.has(p.email));
  if (faltam.length === 0) {
    throw new Error(
      `Já existem todas as pessoas de teste (${emails.join(", ")}). Para criar de novo, com segredos novos: pnpm dev:pessoas-teste --recriar (ou só uma: --recriar --so <e-mail>)`,
    );
  }
  if (jaExistem.size > 0) console.log(`Já existem e ficam como estão: ${[...jaExistem].join(", ")}.`);

  for (const dados of faltam) {
    const pessoa = await criarPessoaDeTeste({ ...dados, senha: SENHA });
    await mostrar(pessoa);
  }
  console.log("Entre em http://localhost:3000/painel/entrar com o e-mail, a senha e o código do aplicativo.");
}

async function mostrar(p: PessoaDeTeste) {
  console.log("".padEnd(60, "─"));
  console.log(`${p.nome} · perfil ${p.perfil}`);
  console.log(`  E-mail: ${p.email}`);
  console.log(`  Senha:  ${p.senha}`);
  console.log(`  Segredo das duas etapas (digite no aplicativo, se não der para ler o QR): ${p.segredoTotp}`);
  console.log(`  Códigos de recuperação: ${p.codigosRecuperacao.join(" ")}`);
  console.log("  QR code para o aplicativo autenticador:");
  console.log(await QRCode.toString(p.uriTotp, { type: "terminal", small: true }));
}

main()
  .catch((erro: unknown) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => fecharBanco());
