import "./carregar-env";

import { fecharBanco } from "@/lib/db";
import { varrerParceiros } from "@/lib/parceiros/tarefa";

// SÓ PARA DESENVOLVIMENTO (#19). Roda uma vez a varredura diária da T06 (E64), com o relógio de
// agora: o agendado cujo dia chegou passa a Publicado e o vencido vai para Arquivado, com a Atividade
// do sistema. É o que o pg-boss faz sozinho às 00h05 da Bahia; aqui, sem esperar a meia-noite.
//
// Uso: pnpm dev:parceiros-varrer

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Este comando é só para desenvolvimento e não roda com NODE_ENV=production.");
  }
  const { entraram, venceram } = await varrerParceiros();
  console.log(`Varredura dos parceiros: ${entraram} entraram no site, ${venceram} foram arquivados por vencer.`);
}

main()
  .catch((erro: unknown) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => fecharBanco());
