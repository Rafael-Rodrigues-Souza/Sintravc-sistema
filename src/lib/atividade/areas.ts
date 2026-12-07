import type { AreaDoPainel } from "@/lib/permissoes";
import { ITEM_DA_AREA } from "@/lib/permissoes/menu";

/**
 * As áreas da Atividade (E73), num lugar só: o nome e o ícone vêm do menu; aqui fica só se a área é
 * `compartilhada` (quem vê a área no painel vê também os registros dela; as outras, só o ADM geral) e as
 * áreas que existem só na Atividade. Uma área nova do menu sem linha aqui não compila.
 * A ordem das chaves é a ordem do seletor.
 */
const DAS_AREAS_DO_MENU = {
  conteudos: { compartilhada: true },
  comunicados: { compartilhada: true },
  radio: { compartilhada: true },
  pagina_inicial: { compartilhada: true },
  beneficios: { compartilhada: true },
  midia: { compartilhada: true },
  configuracoes: { compartilhada: true },
  servicos: { compartilhada: false },
  agenda: { compartilhada: false },
  equipe: { compartilhada: false },
  atividade: { compartilhada: false },
  visao_geral: { compartilhada: false },
} satisfies Record<AreaDoPainel, { compartilhada: boolean }>;

/** As áreas que não são do menu: o login e a recuperação do acesso. */
const SO_DA_ATIVIDADE = {
  acesso: { rotulo: "Acesso ao painel", icone: "Users", compartilhada: false },
};

export type DadosDaArea = { area: string; rotulo: string; icone: string; compartilhada: boolean };

/** Todas as áreas conhecidas, na ordem do seletor. */
export const AREAS_DA_ATIVIDADE: DadosDaArea[] = [
  ...Object.entries(DAS_AREAS_DO_MENU).map(([area, { compartilhada }]) => {
    const { rotulo, icone } = ITEM_DA_AREA[area as AreaDoPainel];
    return { area, rotulo, icone, compartilhada };
  }),
  ...Object.entries(SO_DA_ATIVIDADE).map(([area, dados]) => ({ area, ...dados })),
];

const POR_AREA = new Map(AREAS_DA_ATIVIDADE.map((a) => [a.area, a]));

/** Os dados da área; uma área ainda desconhecida aparece com o próprio nome e não é compartilhada. */
export const dadosDaArea = (area: string): DadosDaArea => POR_AREA.get(area) ?? { area, rotulo: area, icone: "History", compartilhada: false };
