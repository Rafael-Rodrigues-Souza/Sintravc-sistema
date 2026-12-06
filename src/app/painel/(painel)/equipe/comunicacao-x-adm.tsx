import { Check, Lock } from "lucide-react";

import { pode, type QuemDaEquipe } from "@/lib/permissoes";

const COM: QuemDaEquipe = { tipo: "equipe", id: "", perfil: "COM" };

/**
 * Itens do cartão (Figma 168:18397). A coluna de cada item vem da matriz (pode com o perfil
 * Comunicação), e não do texto: se a matriz mudar, o cartão acompanha (E41).
 */
export const ITENS_COMUNICACAO_X_ADM: { titulo: string; detalhe?: string; comunicacaoFaz: () => boolean }[] = [
  {
    titulo: "Criar, editar e publicar notícias",
    detalhe: "Inclusive notícias sobre acordos e editais, com o link do documento oficial",
    comunicacaoFaz: () => pode(COM, "publicar", { tipo: "noticia" }),
  },
  { titulo: "Comunicados (faixas do site)", detalhe: "Criar, agendar e tirar do ar", comunicacaoFaz: () => pode(COM, "gerenciar", { tipo: "comunicado" }) },
  { titulo: "Rádio Chofer", detalhe: "Adicionar e organizar episódios", comunicacaoFaz: () => pode(COM, "gerenciar", { tipo: "radio" }) },
  {
    titulo: "Página inicial (destaques)",
    detalhe: "Escolher o que aparece em destaque",
    comunicacaoFaz: () => pode(COM, "gerenciar", { tipo: "pagina_inicial" }),
  },
  { titulo: "Mídia", detalhe: "Enviar e organizar fotos e arquivos", comunicacaoFaz: () => pode(COM, "enviar", { tipo: "midia" }) },
  {
    titulo: "Ver e baixar editais e acordos",
    detalhe: "Só consulta, sem editar",
    comunicacaoFaz: () => pode(COM, "baixar", { tipo: "documento" }),
  },
  {
    titulo: "Publicar, substituir ou remover editais, acordos e convenções",
    detalhe: "PDF oficial e assinado, com confirmação extra",
    comunicacaoFaz: () => pode(COM, "publicar", { tipo: "documento" }),
  },
  { titulo: "Benefícios e parceiros", comunicacaoFaz: () => pode(COM, "gerenciar", { tipo: "beneficio" }) },
  {
    titulo: "Configurações do site e categorias",
    comunicacaoFaz: () => pode(COM, "gerenciar", { tipo: "config_site" }) || pode(COM, "gerenciar", { tipo: "categoria" }),
  },
  { titulo: "Equipe, perfis e segurança", comunicacaoFaz: () => pode(COM, "convidar", { tipo: "equipe" }) },
  {
    titulo: "Serviços de agendamento e responsáveis",
    comunicacaoFaz: () => pode(COM, "criar", { tipo: "servico", responsaveisIds: [] }),
  },
  { titulo: "Atividade (auditoria)", comunicacaoFaz: () => pode(COM, "ver", { tipo: "atividade" }) },
];

/** Cartão "Comunicação × Administrador geral" (RF52, Figma 168:18397). */
export function ComunicacaoXAdm() {
  const faz = ITENS_COMUNICACAO_X_ADM.filter((i) => i.comunicacaoFaz());
  const naoFaz = ITENS_COMUNICACAO_X_ADM.filter((i) => !i.comunicacaoFaz());
  return (
    <section
      aria-labelledby="comunicacao-x-adm"
      className="overflow-hidden rounded-[16px] border border-borda-padrao bg-fundo-superficie"
    >
      <div className="flex flex-col gap-1 px-6 pt-5 pb-4">
        <h2 id="comunicacao-x-adm" className="texto-titulo-card text-texto-primario">
          Comunicação × Administrador geral
        </h2>
        <p className="texto-pequeno text-texto-secundario">
          O que a equipe de Comunicação faz sozinha e o que fica com os administradores, como os documentos oficiais.
        </p>
      </div>
      <div className="grid border-t border-borda-padrao md:grid-cols-2">
        <Coluna titulo="Comunicação pode" itens={faz} pode />
        <Coluna titulo="Só administradores" itens={naoFaz} pode={false} />
      </div>
    </section>
  );
}

function Coluna({ titulo, itens, pode: podeFazer }: { titulo: string; itens: typeof ITENS_COMUNICACAO_X_ADM; pode: boolean }) {
  const Icone = podeFazer ? Check : Lock;
  return (
    <div className="flex flex-col gap-3 px-6 py-5 not-first:border-t not-first:border-borda-padrao md:not-first:border-t-0 md:not-first:border-l">
      <h3 className={podeFazer ? "self-start rounded-full bg-status-aviso-fundo px-2.5 py-1 texto-etiqueta text-status-aviso-texto" : "self-start rounded-full bg-destaque-azul-suave px-2.5 py-1 texto-etiqueta text-destaque-azul"}>
        {titulo}
      </h3>
      <ul className="flex flex-col gap-3">
        {itens.map((item) => (
          <li key={item.titulo} className="flex gap-2.5">
            <Icone aria-hidden className={podeFazer ? "mt-0.5 size-4 shrink-0 text-status-sucesso-texto" : "mt-0.5 size-4 shrink-0 text-texto-terciario"} />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="texto-rotulo text-texto-primario">{item.titulo}</span>
              {item.detalhe ? <span className="texto-pequeno text-texto-secundario">{item.detalhe}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
