import { eq } from "drizzle-orm";
import { z } from "zod";

import { armazenamentoS3, type Armazenamento } from "@/lib/armazenamento";
import { registrarAtividade } from "@/lib/atividade";
import { banco, type Transacao } from "@/lib/db";
import { pessoaEquipe } from "@/lib/db/schema";
import { NOME_MAXIMO } from "@/lib/equipe/regras";
import { exigir, type QuemDaEquipe } from "@/lib/permissoes";

import { novaChaveDaFoto } from "./endereco";
import { ErroPerfil, prepararFoto } from "./foto";

export { ErroPerfil } from "./foto";

/**
 * A própria pessoa da equipe muda a foto e o nome pelo menu da conta (US44, E78). Cada função confere
 * no servidor que a pessoa mexe só no próprio perfil (`perfil_proprio`) e grava a Atividade na mesma
 * transação (RNF01, RNF04).
 */

type Deps = { quem: QuemDaEquipe; armazenamento?: Armazenamento };

const alvo = (pessoa: { id: string; nome: string }) => ({ tipo: "pessoa_equipe", id: pessoa.id, rotulo: pessoa.nome });

async function travar(tx: Transacao, pessoaId: string) {
  const [pessoa] = await tx
    .select({ id: pessoaEquipe.id, nome: pessoaEquipe.nome, imagem: pessoaEquipe.imagem })
    .from(pessoaEquipe)
    .where(eq(pessoaEquipe.id, pessoaId))
    .for("update");
  if (!pessoa) throw new ErroPerfil("Não encontramos o seu acesso. Entre de novo no painel.");
  return pessoa;
}

/** Apaga um arquivo que não serve mais. Se falhar, fica no armazenamento: vai para o log, sem desfazer nada. */
async function apagarSemFalhar(armazenamento: Armazenamento, chave: string) {
  await armazenamento.apagar(chave).catch((erro: unknown) => {
    console.error(`[perfil] não foi possível apagar ${chave}`, erro);
  });
}

// --- Nome -------------------------------------------------------------------------

const esquemaNome = z
  .string()
  .trim()
  .min(1, { error: "Informe o seu nome." })
  .max(NOME_MAXIMO, { error: `O nome pode ter até ${NOME_MAXIMO} caracteres.` });

export async function trocarNome(pessoaId: string, nome: string, { quem }: Deps): Promise<{ mudou: boolean }> {
  exigir(quem, "editar", { tipo: "perfil_proprio", pessoaId });
  const validado = esquemaNome.safeParse(nome);
  if (!validado.success) throw new ErroPerfil(validado.error.issues[0]!.message, "nome");
  const novo = validado.data;

  return banco().transaction(async (tx) => {
    const pessoa = await travar(tx, pessoaId);
    if (pessoa.nome === novo) return { mudou: false };
    await tx.update(pessoaEquipe).set({ nome: novo }).where(eq(pessoaEquipe.id, pessoa.id));
    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: quem.id },
      acao: "perfil.editar_nome",
      area: "equipe",
      alvo: { ...alvo(pessoa), rotulo: novo },
      detalhe: { antes: { nome: pessoa.nome }, depois: { nome: novo } },
    });
    return { mudou: true };
  });
}

// --- Foto -------------------------------------------------------------------------

/**
 * Troca a foto. O arquivo novo vai para o armazenamento antes da transação; se a gravação falhar, ele é
 * apagado. Depois de gravar, o antigo é apagado.
 */
export async function trocarFoto(pessoaId: string, bytes: Uint8Array, deps: Deps): Promise<{ chave: string }> {
  exigir(deps.quem, "editar", { tipo: "perfil_proprio", pessoaId });
  const armazenamento = deps.armazenamento ?? armazenamentoS3;
  const conteudo = await prepararFoto(bytes);
  const chave = novaChaveDaFoto(pessoaId);
  await armazenamento.enviar({ chave, conteudo, tipo: "image/webp" });

  let antiga: string | null;
  try {
    antiga = await banco().transaction(async (tx) => {
      const pessoa = await travar(tx, pessoaId);
      await tx.update(pessoaEquipe).set({ imagem: chave }).where(eq(pessoaEquipe.id, pessoa.id));
      await registrarAtividade(tx, {
        ator: { tipo: "pessoa", id: deps.quem.id },
        acao: "perfil.trocar_foto",
        area: "equipe",
        alvo: alvo(pessoa),
      });
      return pessoa.imagem;
    });
  } catch (erro) {
    await apagarSemFalhar(armazenamento, chave);
    throw erro;
  }
  if (antiga) await apagarSemFalhar(armazenamento, antiga);
  return { chave };
}

/** Remove a foto: voltam as iniciais. Sem foto, não faz nada. */
export async function removerFoto(pessoaId: string, deps: Deps): Promise<void> {
  exigir(deps.quem, "editar", { tipo: "perfil_proprio", pessoaId });
  const armazenamento = deps.armazenamento ?? armazenamentoS3;
  const antiga = await banco().transaction(async (tx) => {
    const pessoa = await travar(tx, pessoaId);
    if (!pessoa.imagem) return null;
    await tx.update(pessoaEquipe).set({ imagem: null }).where(eq(pessoaEquipe.id, pessoa.id));
    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: deps.quem.id },
      acao: "perfil.remover_foto",
      area: "equipe",
      alvo: alvo(pessoa),
    });
    return pessoa.imagem;
  });
  if (antiga) await apagarSemFalhar(armazenamento, antiga);
}
