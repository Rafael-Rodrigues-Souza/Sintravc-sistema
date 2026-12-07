import { FileText, FolderClosed, Megaphone, Scale, SquarePlay } from "lucide-react";

/** Os itens do menu Criar (Figma 214:33805), também no Criar rapidamente da Visão geral (E74). */
export type ItemCriar = { rotulo: string; descricao: string; icone: typeof FileText; href: string };

export const ITENS: ItemCriar[] = [
  { rotulo: "Notícia", descricao: "Texto, fotos e vídeos. Pode citar editais e acordos.", icone: FileText, href: "/painel/conteudos/noticia/nova" },
  { rotulo: "Comunicado", descricao: "Faixa de aviso no topo do site", icone: Megaphone, href: "/painel/comunicados?novo=1" },
  { rotulo: "Episódio da Rádio Chofer", descricao: "Vídeo do YouTube", icone: SquarePlay, href: "/painel/radio?novo=1" },
];

/** Edital e acordo: só os ADMs da Comunicação criam (RN08, E65). */
export const DOCUMENTOS: ItemCriar[] = [
  { rotulo: "Edital", descricao: "Documento oficial em PDF", icone: FolderClosed, href: "/painel/conteudos/documento/nova?tipo=edital" },
  { rotulo: "Acordo ou convenção", descricao: "Documento oficial em PDF", icone: Scale, href: "/painel/conteudos/documento/nova?tipo=acordo" },
];
