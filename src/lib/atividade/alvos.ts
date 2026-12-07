import { editorDo } from "@/lib/conteudos/editor";
import { pode, type QuemDaEquipe, type Recurso } from "@/lib/permissoes";

/**
 * Os tipos de alvo da Atividade (E73), num lugar só: como o alvo entra na frase e para onde o “Abrir” leva.
 * Um tipo novo pede só uma linha aqui; sem ela, a frase usa só o rótulo e o “Abrir” não aparece.
 */

/** Como o alvo entra na frase depois do verbo. */
type Objeto =
  /** “publicou a notícia “Assembleia”” */
  | { comRotulo: string }
  /** O objeto já diz tudo e o rótulo só repetiria: “publicou a página inicial”. */
  | { semRotulo: string };

/** Os recursos que têm a ação “ver” na matriz: o “Abrir” exige que a pessoa possa ver o item. */
type RecursoQueSeVe = Extract<Recurso, { tipo: "noticia" | "documento" | "comunicado" | "radio" | "pagina_inicial" | "beneficio" | "midia" | "categoria" | "config_site" | "servico" | "equipe" | "pessoa_atendida" | "agenda" }>;

type Alvo = {
  /** Sem objeto: a frase leva só o rótulo (“convidou “Paulo Mendes””). */
  objeto?: Objeto;
  abrir?: { recurso: RecursoQueSeVe; endereco: (id: string) => string };
};

const ALVOS: Record<string, Alvo> = {
  noticia: { objeto: { comRotulo: "a notícia" }, abrir: { recurso: { tipo: "noticia" }, endereco: (id) => editorDo("noticia", id) } },
  edital: { objeto: { comRotulo: "o edital" }, abrir: { recurso: { tipo: "documento" }, endereco: (id) => editorDo("edital", id) } },
  acordo: { objeto: { comRotulo: "o acordo" }, abrir: { recurso: { tipo: "documento" }, endereco: (id) => editorDo("acordo", id) } },
  // Não é alvo: é o começo de “documento.publicar”, que vale para edital e acordo (o nome no seletor de Ação).
  documento: { objeto: { comRotulo: "o documento" } },
  comunicado: { objeto: { comRotulo: "o comunicado" }, abrir: { recurso: { tipo: "comunicado" }, endereco: () => "/painel/comunicados" } },
  episodio: { objeto: { comRotulo: "o episódio" }, abrir: { recurso: { tipo: "radio" }, endereco: () => "/painel/radio" } },
  programa: { objeto: { semRotulo: "o programa ao vivo" }, abrir: { recurso: { tipo: "radio" }, endereco: () => "/painel/radio" } },
  pagina_inicial: { objeto: { semRotulo: "a página inicial" }, abrir: { recurso: { tipo: "pagina_inicial" }, endereco: () => "/painel/pagina-inicial" } },
  destaque: { objeto: { comRotulo: "o destaque" }, abrir: { recurso: { tipo: "pagina_inicial" }, endereco: () => "/painel/pagina-inicial" } },
  parceiro: { objeto: { comRotulo: "o parceiro" }, abrir: { recurso: { tipo: "beneficio" }, endereco: () => "/painel/beneficios" } },
  midia: { objeto: { comRotulo: "o arquivo" }, abrir: { recurso: { tipo: "midia" }, endereco: () => "/painel/midia" } },
  categoria: { objeto: { comRotulo: "a categoria" }, abrir: { recurso: { tipo: "categoria" }, endereco: () => "/painel/configuracoes" } },
  config_site: { objeto: { semRotulo: "os dados do site" }, abrir: { recurso: { tipo: "config_site" }, endereco: () => "/painel/configuracoes" } },
  servico: { objeto: { comRotulo: "o serviço" }, abrir: { recurso: { tipo: "servico", responsaveisIds: [] }, endereco: () => "/painel/servicos" } },
  agendamento: { objeto: { comRotulo: "o atendimento de" } },
  bloqueio: { objeto: { comRotulo: "o bloqueio" }, abrir: { recurso: { tipo: "agenda" }, endereco: () => "/painel/agenda/bloqueios" } },
  pessoa_atendida: { objeto: { comRotulo: "o cadastro de" }, abrir: { recurso: { tipo: "pessoa_atendida" }, endereco: (id) => `/painel/agenda/pessoas/${id}` } },
  pessoa_equipe: { abrir: { recurso: { tipo: "equipe" }, endereco: () => "/painel/equipe" } },
  atividade: { objeto: { semRotulo: "a Atividade" } },
};

const alvo = (tipo: string): Alvo => (Object.hasOwn(ALVOS, tipo) ? ALVOS[tipo]! : {});

export const objetoDoAlvo = (tipo: string): Objeto | undefined => alvo(tipo).objeto;

/** O endereço do “Abrir” do detalhe, só se a pessoa pode ver o tipo do alvo (E73). O excluído não abre. */
export function enderecoParaAbrir(quem: QuemDaEquipe, registro: { acao: string; alvoTipo: string; alvoId: string }): string | null {
  const abrir = alvo(registro.alvoTipo).abrir;
  if (!abrir || registro.acao.endsWith(".excluir")) return null;
  return pode(quem, "ver", abrir.recurso) ? abrir.endereco(registro.alvoId) : null;
}
