import { eq, sql } from "drizzle-orm";

import { registrarAtividade } from "@/lib/atividade";
import { slugificar } from "@/lib/conteudos/publicar";
import { banco } from "@/lib/db";
import { configSite, ID_CONFIG_SITE } from "@/lib/db/schema";
import { exigir, type QuemDaEquipe } from "@/lib/permissoes";

import { esquemaConfigSite, type ConfigSite } from "./esquema";
import { limparCacheConfigSite } from "./index";

/** O que Configurações › Site edita: tudo, menos o programa ao vivo, que fica na área Rádio Chofer (E61). */
const esquemaEditavel = esquemaConfigSite.omit({ programa: true });
export type ConfigSiteEditavel = Omit<ConfigSite, "programa">;

/** Erro do formulário, com o caminho do campo ("contato.telefone"). */
export class ErroConfigSite extends Error {
  constructor(
    mensagem: string,
    readonly campo?: string,
  ) {
    super(mensagem);
    this.name = "ErroConfigSite";
  }
}

type Deps = { quem: QuemDaEquipe };

/** Para o formulário: direto do banco, sem o cache do site (quem edita vê o que está gravado). */
export async function lerConfigSiteParaEditar(deps: Deps): Promise<ConfigSiteEditavel> {
  exigir(deps.quem, "ver", { tipo: "config_site" });
  const [linha] = await banco().select({ dados: configSite.dados }).from(configSite).where(eq(configSite.id, ID_CONFIG_SITE));
  return esquemaEditavel.parse(linha?.dados);
}

/** Marco novo (âncora vazia) ganha a âncora do título; a de um marco que já existe não muda (E72). */
function comAncoras(entrada: unknown): unknown {
  const historia = (entrada as { historia?: { marcos?: unknown } } | null)?.historia;
  if (!Array.isArray(historia?.marcos)) return entrada;
  const marcos = historia.marcos as { id?: unknown; titulo?: unknown }[];
  const usadas = new Set(marcos.map((m) => m?.id).filter(Boolean));
  const comId = marcos.map((m) => {
    if (m?.id) return m;
    const base = slugificar(String(m?.titulo ?? ""), "marco");
    let id = base;
    for (let n = 2; usadas.has(id); n++) id = `${base}-${n}`;
    usadas.add(id);
    return { ...m, id };
  });
  return { ...(entrada as object), historia: { ...historia, marcos: comId } };
}

/** { contato: { telefone } } → { "contato.telefone" }. Listas ficam inteiras numa chave. */
function achatar(valor: unknown, prefixo = "", saida: Record<string, unknown> = {}): Record<string, unknown> {
  if (valor && typeof valor === "object" && !Array.isArray(valor)) {
    for (const [chave, v] of Object.entries(valor)) achatar(v, prefixo ? `${prefixo}.${chave}` : chave, saida);
  } else {
    saida[prefixo] = valor;
  }
  return saida;
}

/**
 * Grava Configurações › Site (RF53, RN43). Só as chaves desta tela mudam: o `programa` é mantido. A
 * Atividade guarda o antes e o depois de cada campo que mudou, na mesma transação. Dois administradores
 * salvando juntos: vale o último (E72).
 */
export async function gravarConfigSite(entrada: unknown, deps: Deps): Promise<void> {
  exigir(deps.quem, "gerenciar", { tipo: "config_site" });
  const conferido = esquemaEditavel.safeParse(comAncoras(entrada));
  if (!conferido.success) {
    const problema = conferido.error.issues[0];
    throw new ErroConfigSite(problema?.message ?? "Confira os dados do site.", problema?.path.join("."));
  }
  const novo = conferido.data;

  await banco().transaction(async (tx) => {
    const [linha] = await tx.select({ dados: configSite.dados }).from(configSite).where(eq(configSite.id, ID_CONFIG_SITE)).for("update");
    if (!linha) throw new ErroConfigSite("Os dados do site não foram encontrados. Atualize a página.");
    const { programa, ...gravado } = linha.dados as ConfigSite;
    // O jsonb muda a ordem das chaves: passar pelo esquema deixa as duas na mesma ordem para comparar.
    const antes = esquemaEditavel.safeParse(gravado).data ?? gravado;

    const camposAntes = achatar(antes);
    const camposDepois = achatar(novo);
    const mudou = [...new Set([...Object.keys(camposAntes), ...Object.keys(camposDepois)])].filter(
      (k) => JSON.stringify(camposAntes[k]) !== JSON.stringify(camposDepois[k]),
    );
    if (mudou.length === 0) return;

    await tx
      .update(configSite)
      .set({ dados: sql`${JSON.stringify({ ...novo, programa })}::jsonb` })
      .where(eq(configSite.id, ID_CONFIG_SITE));
    await registrarAtividade(tx, {
      ator: { tipo: "pessoa", id: deps.quem.id },
      acao: "config_site.editar",
      area: "configuracoes",
      alvo: { tipo: "config_site", id: ID_CONFIG_SITE, rotulo: "Dados do site" },
      detalhe: {
        de: Object.fromEntries(mudou.map((k) => [k, camposAntes[k] ?? null])),
        para: Object.fromEntries(mudou.map((k) => [k, camposDepois[k] ?? null])),
      },
    });
  });
  limparCacheConfigSite();
}
