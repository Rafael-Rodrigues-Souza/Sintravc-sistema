/**
 * A resposta que a tela usa quando a server action nem chega ao servidor (sem internet): o mesmo
 * formato de erro das respostas, para cair no mesmo aviso, e o botão da ação volta ao normal (#126).
 */
export const SEM_CONEXAO = {
  tipo: "erro",
  mensagem: "Sem conexão com o servidor. Confira a internet e tente de novo.",
} as const satisfies { tipo: "erro"; mensagem: string };

/** O mesmo aviso para as ações que respondem `{ erro }` (Equipe e formulários com useActionState). */
export const ERRO_SEM_CONEXAO: { erro: string; campo?: undefined } = { erro: SEM_CONEXAO.mensagem };

/**
 * Para o useActionState: sem internet, a ação vira o erro do formulário e o botão volta ao normal, em vez
 * de a tela de erro tomar o lugar do formulário (#126). O React limpa os campos depois da ação: `repor`
 * devolve o que a pessoa digitou, como as ações já fazem nos outros erros.
 */
export function comConexao<E extends { erro?: string }>(
  acao: (anterior: E, formulario: FormData) => Promise<E>,
  repor?: (formulario: FormData) => Partial<E>,
) {
  return (anterior: E, formulario: FormData): Promise<E> =>
    acao(anterior, formulario).catch(() => ({ ...anterior, ...repor?.(formulario), ...ERRO_SEM_CONEXAO }));
}

/** O `repor` dos formulários que devolvem o e-mail digitado (Entrar e Esqueci a senha). */
export const emailDigitado = (formulario: FormData) => ({ email: String(formulario.get("email") ?? "") });
