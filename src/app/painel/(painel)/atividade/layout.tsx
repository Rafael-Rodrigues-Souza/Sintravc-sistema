import { exigirArea } from "@/lib/acesso/sessao-da-equipe";

/**
 * Atividade (E73). Confere a permissão antes do loading.tsx: dentro do limite de carregamento a resposta já
 * começou (status 200) e o forbidden() da página não consegue mais responder 403 (como na Agenda, E67).
 */
export default async function LayoutAtividade({ children }: { children: React.ReactNode }) {
  await exigirArea("atividade");
  return children;
}
