import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { pessoaEquipe } from "@/lib/db/schema";
import { SemPermissao } from "@/lib/permissoes";
import { jpgComGps } from "@/testes/arquivos/gerar";
import { armazenamentoEmMemoria } from "@/testes/armazenamento-memoria";
import { pessoaDaEquipe } from "@/testes/equipe";
import { erroDe } from "@/testes/erro-de";
import { atividadesDe } from "@/testes/noticias";

import { ErroPerfil, removerFoto, trocarFoto, trocarNome } from "./gravar";

async function linhaDe(id: string) {
  const [p] = await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, id));
  return p!;
}

describe("trocarNome (US44, E78)", () => {
  it("a própria pessoa troca o nome, sem espaços nas pontas, e a Atividade guarda o antes e o depois", async () => {
    const quem = await pessoaDaEquipe("COM", "Ana Souza");

    expect(await trocarNome(quem.id, "  Ana Souza Lima  ", { quem })).toEqual({ mudou: true });

    expect((await linhaDe(quem.id)).nome).toBe("Ana Souza Lima");
    expect(await atividadesDe(quem.id)).toEqual([
      expect.objectContaining({
        acao: "perfil.editar_nome",
        atorId: quem.id,
        detalhe: { antes: { nome: "Ana Souza" }, depois: { nome: "Ana Souza Lima" } },
      }),
    ]);
  });

  it("o mesmo nome não grava nada nem vai para a Atividade", async () => {
    const quem = await pessoaDaEquipe("COM", "Bia Reis");
    expect(await trocarNome(quem.id, "Bia Reis ", { quem })).toEqual({ mudou: false });
    expect(await atividadesDe(quem.id)).toEqual([]);
  });

  it("nome vazio ou com mais de 80 caracteres é recusado no campo nome", async () => {
    const quem = await pessoaDaEquipe();
    expect(await erroDe(trocarNome(quem.id, "   ", { quem }))).toMatchObject({ campo: "nome", message: "Informe o seu nome." });
    expect(await erroDe(trocarNome(quem.id, "a".repeat(81), { quem }))).toBeInstanceOf(ErroPerfil);
  });

  it("ninguém troca o nome de outra pessoa, nem o ADM (CA-US44.5)", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const outra = await pessoaDaEquipe("COM", "Carlos Lima");

    expect(await erroDe(trocarNome(outra.id, "Outro nome", { quem: adm }))).toBeInstanceOf(SemPermissao);

    expect((await linhaDe(outra.id)).nome).toBe("Carlos Lima");
    expect(await atividadesDe(outra.id)).toEqual([]);
  });
});

describe("trocarFoto e removerFoto (US44, E78)", () => {
  it("envia a foto: grava a chave nova, guarda o arquivo WebP e registra na Atividade", async () => {
    const quem = await pessoaDaEquipe();
    const { armazenamento, objetos } = armazenamentoEmMemoria();

    const { chave } = await trocarFoto(quem.id, await jpgComGps(800, 600), { quem, armazenamento });

    expect(chave).toMatch(new RegExp(`^perfil/${quem.id}-[0-9a-f]{16}\\.webp$`));
    expect((await linhaDe(quem.id)).imagem).toBe(chave);
    expect(objetos.get(chave)?.tipo).toBe("image/webp");
    expect((await atividadesDe(quem.id)).map((a) => a.acao)).toEqual(["perfil.trocar_foto"]);
  });

  it("trocar apaga o arquivo antigo, e o nome do arquivo muda a cada troca", async () => {
    const quem = await pessoaDaEquipe();
    const { armazenamento, objetos } = armazenamentoEmMemoria();
    const primeira = await trocarFoto(quem.id, await jpgComGps(400, 300), { quem, armazenamento });

    const segunda = await trocarFoto(quem.id, await jpgComGps(400, 300), { quem, armazenamento });

    expect(segunda.chave).not.toBe(primeira.chave);
    expect(objetos.has(primeira.chave)).toBe(false);
    expect([...objetos.keys()]).toEqual([segunda.chave]);
  });

  it("remover apaga o arquivo e a chave, e registra na Atividade", async () => {
    const quem = await pessoaDaEquipe();
    const { armazenamento, objetos } = armazenamentoEmMemoria();
    const { chave } = await trocarFoto(quem.id, await jpgComGps(400, 300), { quem, armazenamento });

    await removerFoto(quem.id, { quem, armazenamento });

    expect((await linhaDe(quem.id)).imagem).toBeNull();
    expect(objetos.has(chave)).toBe(false);
    expect((await atividadesDe(quem.id)).map((a) => a.acao)).toEqual(["perfil.trocar_foto", "perfil.remover_foto"]);
  });

  it("se a gravação no banco falhar, o arquivo novo é apagado e a foto antiga fica", async () => {
    const quem = await pessoaDaEquipe();
    const { armazenamento, objetos } = armazenamentoEmMemoria();
    const antiga = await trocarFoto(quem.id, await jpgComGps(400, 300), { quem, armazenamento });
    // A pessoa some entre o envio e a gravação: a transação não acha a linha e desiste.
    const fantasma = { ...quem, id: crypto.randomUUID() };

    expect(await erroDe(trocarFoto(fantasma.id, await jpgComGps(400, 300), { quem: fantasma, armazenamento }))).toBeInstanceOf(ErroPerfil);

    expect([...objetos.keys()]).toEqual([antiga.chave]);
  });

  it("ninguém troca nem remove a foto de outra pessoa, e nada é enviado (CA-US44.5)", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const outra = await pessoaDaEquipe();
    const { armazenamento, objetos } = armazenamentoEmMemoria();

    expect(await erroDe(trocarFoto(outra.id, await jpgComGps(400, 300), { quem: adm, armazenamento }))).toBeInstanceOf(SemPermissao);
    expect(await erroDe(removerFoto(outra.id, { quem: adm, armazenamento }))).toBeInstanceOf(SemPermissao);

    expect(objetos.size).toBe(0);
    expect(await atividadesDe(outra.id)).toEqual([]);
  });

  it("remover sem foto não faz nada", async () => {
    const quem = await pessoaDaEquipe();
    const { armazenamento } = armazenamentoEmMemoria();
    await removerFoto(quem.id, { quem, armazenamento });
    expect(await atividadesDe(quem.id)).toEqual([]);
  });
});
