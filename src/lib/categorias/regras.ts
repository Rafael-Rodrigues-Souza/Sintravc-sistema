import { z } from "zod";

import type { estadoConteudo, estadoEpisodio, estadoParceiro } from "@/lib/db/schema";

/** Cores do selo (o visual de cada uma fica em `src/components/selo-categoria.tsx`). */
export const CORES_DA_CATEGORIA = ["azul", "marinho", "amarelo", "vermelho", "aviso"] as const;
export type CorDaCategoria = (typeof CORES_DA_CATEGORIA)[number];

export const ESCOPOS = ["noticias", "documentos", "radio", "beneficios"] as const;
export type Escopo = (typeof ESCOPOS)[number];

/** Limite técnico do nome (E72): a tela e o servidor usam o mesmo número. */
export const NOME_DA_CATEGORIA_MAX = 40;

export type CampoDaCategoria = "nome" | "cor" | "escopos";

/** Erro esperado das Configurações › Categorias. A mensagem vai direto para a tela. */
export class ErroCategoria extends Error {
  constructor(
    readonly codigo: "invalido" | "em_uso" | "nao_encontrada",
    mensagem: string,
    readonly campo?: CampoDaCategoria,
  ) {
    super(mensagem);
    this.name = "ErroCategoria";
  }
}

export const esquemaCamposCategoria = z.object({
  nome: z.string().trim().min(1, "Escreva o nome da categoria.").max(NOME_DA_CATEGORIA_MAX, `Use até ${NOME_DA_CATEGORIA_MAX} caracteres no nome.`),
  cor: z.enum(CORES_DA_CATEGORIA, "Escolha uma das cores da etiqueta."),
  escopos: z.array(z.enum(ESCOPOS, "Lugar desconhecido.")).min(1, "Marque pelo menos um lugar onde a categoria aparece."),
});
export type CamposCategoria = z.infer<typeof esquemaCamposCategoria>;

export function conferirCampos(campos: unknown): CamposCategoria {
  const r = esquemaCamposCategoria.safeParse(campos);
  if (r.success) return { ...r.data, escopos: ESCOPOS.filter((e) => r.data.escopos.includes(e)) };
  const problema = r.error.issues[0]!;
  throw new ErroCategoria("invalido", problema.message, problema.path[0] as CampoDaCategoria);
}

/** Onde uma categoria está em uso: um conteúdo, episódio ou parceiro, com o estado dele. */
export type UsoDaCategoria = { tipo: TipoDoUso; estado: EstadoDoUso };
type EstadoDoUso = (typeof estadoConteudo.enumValues | typeof estadoEpisodio.enumValues | typeof estadoParceiro.enumValues)[number];
export type TipoDoUso = "noticia" | "edital" | "acordo" | "episodio" | "parceiro";

/** Cada tipo só usa categorias de um lugar (escopo). */
export const ESCOPO_DO_TIPO: Record<TipoDoUso, Escopo> = {
  noticia: "noticias",
  edital: "documentos",
  acordo: "documentos",
  episodio: "radio",
  parceiro: "beneficios",
};

const NOMES: Record<TipoDoUso, { um: string; varios: string; feminino: boolean }> = {
  noticia: { um: "notícia", varios: "notícias", feminino: true },
  edital: { um: "edital", varios: "editais", feminino: false },
  acordo: { um: "acordo ou convenção", varios: "acordos e convenções", feminino: false },
  episodio: { um: "episódio do Rádio Chofer", varios: "episódios do Rádio Chofer", feminino: false },
  parceiro: { um: "parceiro de Benefícios", varios: "parceiros de Benefícios", feminino: false },
};

/** Estados que aparecem entre parênteses (o publicado é o normal e não é detalhado). */
const ESTADOS: Record<Exclude<EstadoDoUso, "publicado">, { m: string; f: string; ms: string; fs: string }> = {
  agendado: { m: "agendado", f: "agendada", ms: "agendados", fs: "agendadas" },
  rascunho: { m: "rascunho", f: "rascunho", ms: "rascunhos", fs: "rascunhos" },
  oculto: { m: "oculto", f: "oculta", ms: "ocultos", fs: "ocultas" },
  arquivado: { m: "arquivado", f: "arquivada", ms: "arquivados", fs: "arquivadas" },
};

function juntar(partes: string[]): string {
  return partes.length <= 1 ? (partes[0] ?? "") : `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}`;
}

/** "3 notícias (1 agendada, 1 rascunho) e 2 episódios do Rádio Chofer" (E72). */
export function descreverUsos(usos: UsoDaCategoria[]): string {
  const partes: string[] = [];
  for (const tipo of Object.keys(NOMES) as TipoDoUso[]) {
    const doTipo = usos.filter((u) => u.tipo === tipo);
    if (doTipo.length === 0) continue;
    const nome = NOMES[tipo];
    const detalhes = Object.entries(ESTADOS).flatMap(([estado, rotulo]) => {
      const n = doTipo.filter((u) => u.estado === estado).length;
      if (n === 0) return [];
      const palavra = nome.feminino ? (n === 1 ? rotulo.f : rotulo.fs) : n === 1 ? rotulo.m : rotulo.ms;
      return [doTipo.length === 1 ? palavra : `${n} ${palavra}`];
    });
    partes.push(`${doTipo.length} ${doTipo.length === 1 ? nome.um : nome.varios}${detalhes.length ? ` (${detalhes.join(", ")})` : ""}`);
  }
  return juntar(partes);
}

export const NOME_DO_ESCOPO: Record<Escopo, string> = {
  noticias: "Notícias",
  documentos: "Documentos",
  radio: "Rádio Chofer",
  beneficios: "Benefícios",
};
