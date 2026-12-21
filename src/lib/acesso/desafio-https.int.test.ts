import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { pessoaEquipe, registroAcesso } from "@/lib/db/schema";

import { confirmarCodigo, entrar } from "./entrar";
import { codigoTotp, cookiesDe, criarPessoaDeTeste } from "./pessoas-de-teste";

// Em https, o Better Auth usa o cookie "__Secure-sintravc.two_factor". Este arquivo roda num
// processo próprio do Vitest, então o endereço em https vale só aqui (#151, E92).
process.env.URL_SITE = "https://sintravc.test";

async function novaPessoa() {
  const sufixo = randomUUID().slice(0, 8);
  return criarPessoaDeTeste({ nome: `Https ${sufixo}`, email: `https-${sufixo}@sintravc.local`, perfil: "COM", senha: "senha-certa-123" });
}

/** O valor do cookie do desafio, aberto com a senha certa. */
async function desafio(p: { email: string; senha: string }) {
  const r = await entrar({ email: p.email, senha: p.senha });
  if (r.tipo !== "precisa_codigo") throw new Error(`esperava o desafio, veio ${r.tipo}`);
  const achado = cookiesDe(r.cabecalhos).match(/__Secure-sintravc\.two_factor=([^;]+)/);
  if (!achado) throw new Error("sem o cookie __Secure- do desafio");
  return achado[1]!;
}

const tentativas = async (id: string) => (await banco().select().from(pessoaEquipe).where(eq(pessoaEquipe.id, id)))[0]!.tentativasErradas;

describe("1. a pessoa do desafio é a que o Better Auth confere (https)", () => {
  // Quem ataca sabe a senha do colega: manda o desafio do colega no cookie que o Better Auth lê e o
  // seu próprio no outro nome.
  async function cenario() {
    const colega = await novaPessoa();
    const atacante = await novaPessoa();
    const cookie = `sintravc.two_factor=${await desafio(atacante)}; __Secure-sintravc.two_factor=${await desafio(colega)}`;
    return { colega, atacante, cabecalhos: new Headers({ cookie }) };
  }

  it("o código errado conta para o colega, cujo código foi conferido", async () => {
    const { colega, atacante, cabecalhos } = await cenario();
    await confirmarCodigo({ codigo: "000000" }, { cabecalhos });
    expect({ colega: await tentativas(colega.id), atacante: await tentativas(atacante.id) }).toEqual({ colega: 1, atacante: 0 });
  });

  it("com o código certo do colega, o acesso fica no nome do colega", async () => {
    const { colega, cabecalhos } = await cenario();
    const r = await confirmarCodigo({ codigo: await codigoTotp(colega.segredoTotp) }, { cabecalhos });
    expect(r).toMatchObject({ tipo: "entrou", pessoaId: colega.id });
    expect(await banco().select().from(registroAcesso).where(eq(registroAcesso.pessoaId, colega.id))).toHaveLength(1);
  });
});
