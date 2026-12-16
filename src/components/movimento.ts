import { flushSync } from "react-dom";

/** A pessoa pediu menos movimento no aparelho? Só no navegador. */
export const reduzMovimento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** O `behavior` do scrollIntoView: suave, ou na hora com “reduzir movimento” (E83). */
export const rolagemSuave = (): ScrollBehavior => (reduzMovimento() ? "auto" : "smooth");

/**
 * Troca o tema com a tela inteira mudando junta (E83): as cores esmaecem numa foto só da página, o
 * marcador desliza e o sol e a lua giram (`globals.css`, “Troca de tema”). As peças que se mexem levam
 * `data-tema-parte` e só ganham nome durante a troca, porque o botão de tema aparece mais de uma vez na
 * página. Sem suporte do navegador ou com “reduzir movimento”, troca na hora.
 */
export function trocarTema(seletor: HTMLElement | null, mudar: () => void) {
  if (!seletor || !("startViewTransition" in document) || reduzMovimento()) return mudar();
  tirarNomes();
  for (const p of seletor.querySelectorAll<HTMLElement>("[data-tema-parte]")) p.style.viewTransitionName = `tema-${p.dataset.temaParte}`;
  document.documentElement.dataset.trocandoTema = "";
  const troca = document.startViewTransition(() => flushSync(mudar));
  atual = troca;
  // Um segundo clique no meio pula a troca anterior: não é erro, e quem limpa é a última.
  troca.ready.catch(() => {});
  void troca.finished.finally(() => {
    if (atual !== troca) return;
    atual = null;
    tirarNomes();
    delete document.documentElement.dataset.trocandoTema;
  });
}

let atual: ViewTransition | null = null;

/** Uma troca ainda não terminou: o próximo clique precisa entrar depois dela, e não passar na frente. */
export const temaEmTroca = () => atual !== null;

function tirarNomes() {
  for (const p of document.querySelectorAll<HTMLElement>("[data-tema-parte]")) p.style.viewTransitionName = "";
}
