import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { banco } from "@/lib/db";
import { configSite } from "@/lib/db/schema";
import { SemPermissao, type Perfil } from "@/lib/permissoes";
import { pessoaDaEquipe } from "@/testes/equipe";
import { atividadesDe } from "@/testes/noticias";

import { lerConfigSite, limparCacheConfigSite, type ConfigSite } from ".";
import { ErroConfigSite, gravarConfigSite, lerConfigSiteParaEditar, type ConfigSiteEditavel } from "./gravar";

let original: ConfigSite;

beforeEach(async () => {
  limparCacheConfigSite();
  const [linha] = await banco().select({ dados: configSite.dados }).from(configSite);
  original = linha!.dados as ConfigSite;
});

afterEach(async () => {
  await banco()
    .update(configSite)
    .set({ dados: sql`${JSON.stringify(original)}::jsonb` })
    .where(eq(configSite.id, "site"));
  limparCacheConfigSite();
});

function editavel(mudar: (c: ConfigSiteEditavel) => void = () => {}): ConfigSiteEditavel {
  const resto: Partial<ConfigSite> = structuredClone(original);
  delete resto.programa;
  mudar(resto as ConfigSiteEditavel);
  return resto as ConfigSiteEditavel;
}

async function erroDe(promessa: Promise<unknown>) {
  return promessa.then(
    () => undefined,
    (e: unknown) => e,
  );
}

describe("Configurações › Site: gravar (RF53, RN43, E72)", () => {
  it.each<Perfil>(["COM", "ATD", "ADM_ATD"])("%s não lê para editar nem grava", async (perfil) => {
    const quem = await pessoaDaEquipe(perfil);
    await expect(lerConfigSiteParaEditar({ quem })).rejects.toBeInstanceOf(SemPermissao);
    await expect(gravarConfigSite(editavel(), { quem })).rejects.toBeInstanceOf(SemPermissao);
  });

  it("grava, o site vê na hora (o cache é limpo) e o programa ao vivo fica como estava", async () => {
    const quem = await pessoaDaEquipe("ADM_COM");
    await lerConfigSite(); // enche o cache

    await gravarConfigSite(
      editavel((c) => {
        c.contato.whatsappRecepcao = "5577999990000";
      }),
      { quem },
    );

    const lido = await lerConfigSite();
    expect(lido.contato.whatsappRecepcao).toBe("5577999990000");
    expect(lido.programa).toEqual(original.programa);
    expect(await lerConfigSiteParaEditar({ quem })).toEqual(editavel((c) => (c.contato.whatsappRecepcao = "5577999990000")));
  });

  it("a Atividade guarda só o que mudou, com o antes e o depois", async () => {
    const quem = await pessoaDaEquipe("ADM");
    await gravarConfigSite(
      editavel((c) => {
        c.contato.telefone = "7733330000";
        c.missao = "Missão nova.";
      }),
      { quem },
    );
    const [ultima] = (await atividadesDe("site")).slice(-1);
    expect(ultima).toMatchObject({
      acao: "config_site.editar",
      atorId: quem.id,
      detalhe: {
        de: { "contato.telefone": original.contato.telefone, missao: original.missao },
        para: { "contato.telefone": "7733330000", missao: "Missão nova." },
      },
    });
  });

  it("sem mudança, não grava nem registra Atividade", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const antes = (await atividadesDe("site")).length;
    await gravarConfigSite(editavel(), { quem });
    expect(await atividadesDe("site")).toHaveLength(antes);
  });

  it("recusa dado inválido e diz o campo; nada muda", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const casos: [(c: ConfigSiteEditavel) => void, string][] = [
      [(c) => (c.contato.whatsappRecepcao = "77999990000"), "contato.whatsappRecepcao"],
      [(c) => (c.contato.email = "sem-arroba"), "contato.email"],
      [(c) => (c.redes.instagram = "http://instagram.com/x"), "redes.instagram"],
      [(c) => (c.historia.marcos = []), "historia.marcos"],
    ];
    for (const [mudar, campo] of casos) {
      const erro = await erroDe(gravarConfigSite(editavel(mudar), { quem }));
      expect(erro).toBeInstanceOf(ErroConfigSite);
      expect(erro).toMatchObject({ campo });
    }
    expect(await lerConfigSite()).toEqual(original);
  });

  it("marco novo ganha a âncora do título; a âncora de um marco que já existe não muda", async () => {
    const quem = await pessoaDaEquipe("ADM");
    const primeiro = original.historia.marcos[0]!;
    await gravarConfigSite(
      editavel((c) => {
        c.historia.marcos[0] = { ...primeiro, titulo: "Outro título" };
        c.historia.marcos.push({ id: "", ano: "2026", titulo: "Nova sede própria", resumo: "Resumo.", texto: "Texto." });
        c.historia.marcos.push({ id: "", ano: "2027", titulo: "Nova sede própria", resumo: "Resumo.", texto: "Texto." });
      }),
      { quem },
    );
    const { marcos } = (await lerConfigSite()).historia;
    expect(marcos[0]!.id).toBe(primeiro.id);
    expect(marcos.slice(-2).map((m) => m.id)).toEqual(["nova-sede-propria", "nova-sede-propria-2"]);
  });
});
