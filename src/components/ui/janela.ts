/**
 * Como as janelas entram e saem (E83). Só movimento: a aparência fica em cada janela. A saída é mais
 * curta que a entrada, e “reduzir movimento” deixa só o esmaecer (`globals.css`).
 */

/** O fundo escurecido e as janelas de tela cheia: esmaecem. */
export const JANELA_ESMAECE =
  "duration-(--tempo-medio) data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-(--tempo-rapido) data-[state=open]:animate-in data-[state=open]:fade-in-0";

/** A janela do meio da tela: esmaece e cresce de leve. */
export const JANELA_CENTRAL = `${JANELA_ESMAECE} ease-(--curva-saida) data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95`;

/** O painel preso à direita: desliza. */
export const JANELA_LATERAL =
  "duration-(--tempo-painel) ease-(--curva-gaveta) data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=closed]:duration-(--tempo-medio) data-[state=open]:animate-in data-[state=open]:slide-in-from-right";

/** O que chega numa lista já aberta (“Carregar mais”): esmaece ao entrar. */
export const ENTRA_ESMAECENDO = "animate-in duration-(--tempo-medio) fade-in-0";
