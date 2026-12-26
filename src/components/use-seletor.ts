"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ChangeEvent, type FocusEvent, type KeyboardEvent } from "react";

/**
 * Seletor (`<select>`) que troca a lista sozinho (E97). No seletor fechado, cada tecla já troca a opção e
 * dispara o `change`: sem isto, três setas são três consultas e três entradas no Voltar.
 */

/** O tempo depois da última tecla até a lista carregar. */
const ESPERA_DO_TECLADO_MS = 500;

const TECLAS_QUE_TROCAM = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"]);

/** Tecla que troca a opção sem abrir a lista. Alt+seta e espaço abrem: a escolha lá dentro vale na hora. */
const trocaSemAbrir = (e: KeyboardEvent) =>
  !e.altKey && !e.ctrlKey && !e.metaKey && (TECLAS_QUE_TROCAM.has(e.key) || (e.key.length === 1 && e.key !== " "));

/**
 * A escolha aparece no seletor na hora. Com o mouse, o toque ou a lista aberta, `aplicar` roda na hora; pelo
 * teclado, uma vez, meio segundo depois da última tecla, ou antes, no Enter, no Tab ou ao sair do campo. O
 * Voltar do navegador e o clique num link cancelam o que ainda não foi aplicado. `campo` vai no `<select>`.
 */
export function useSeletor(valor: string, aplicar: (valor: string, peloTeclado: boolean) => void) {
  /** O que a pessoa escolheu e a página ainda não mostra. Sem isto, o seletor volta ao valor antigo na espera. */
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const porTecla = useRef(false);
  const espera = useRef<{ relogio: ReturnType<typeof setTimeout>; valor: string } | null>(null);

  // A espera aplica com a tela de agora, e não com a de quando a tecla foi apertada: outro filtro pode ter chegado.
  const aplicarDeAgora = useRef(aplicar);
  useEffect(() => {
    aplicarDeAgora.current = aplicar;
  });

  /** Esquece a tecla e a espera. */
  const cancelar = () => {
    porTecla.current = false;
    if (espera.current) clearTimeout(espera.current.relogio);
    espera.current = null;
  };

  const aplicarAgora = (novo: string, peloTeclado: boolean) => {
    cancelar();
    // Na mesma transição da página nova: o seletor só larga a escolha quando o valor novo chega.
    iniciar(() => {
      aplicarDeAgora.current(novo, peloTeclado);
      setEscolhido(null);
    });
  };

  const concluir = () => {
    if (espera.current) aplicarAgora(espera.current.valor, true);
  };

  useEffect(() => {
    const aoVoltar = () => {
      cancelar();
      setEscolhido(null);
    };
    window.addEventListener("popstate", aoVoltar);
    return () => {
      window.removeEventListener("popstate", aoVoltar);
      cancelar();
    };
  }, []);

  return {
    pendente,
    campo: {
      value: escolhido ?? valor,
      onChange: (e: ChangeEvent<HTMLSelectElement>) => {
        const novo = e.target.value;
        setEscolhido(novo);
        const peloTeclado = porTecla.current;
        cancelar();
        if (!peloTeclado) return aplicarAgora(novo, false);
        espera.current = { valor: novo, relogio: setTimeout(() => aplicarAgora(novo, true), ESPERA_DO_TECLADO_MS) };
      },
      onKeyDown: (e: KeyboardEvent<HTMLSelectElement>) => {
        porTecla.current = trocaSemAbrir(e);
        // No seletor fechado, o Enter também enviaria o formulário em volta, com outra navegação.
        if (e.key === "Enter") e.preventDefault();
        if (e.key === "Enter" || e.key === "Tab") concluir();
      },
      onPointerDown: () => {
        porTecla.current = false;
      },
      onBlur: (e: FocusEvent<HTMLSelectElement>) => {
        // Clique num link (“Limpar filtros”, outra página): vale o endereço dele, não a troca pendente.
        if (espera.current && e.relatedTarget?.closest("a[href]")) {
          cancelar();
          setEscolhido(null);
        } else concluir();
      },
    },
  };
}

/** A navegação que um seletor começou e a página ainda não mostrou. Uma só: a mais nova cancela a anterior. */
let aCaminho: { de: string; para: string } | null = null;

/** O endereço para onde um seletor já está levando, ou `null`. */
export function enderecoACaminho(): URL | null {
  return aCaminho && aCaminho.de === window.location.href ? new URL(aCaminho.para) : null;
}

function esquecerSeChegou() {
  if (aCaminho?.de !== window.location.href) aCaminho = null;
}

/**
 * O seletor de um filtro que fica no endereço. `destino` monta o endereço novo a partir de `base`, que já tem a
 * escolha de outro seletor ainda carregando: dois seletores seguidos valem juntos. Enquanto o foco não sai do
 * seletor, as trocas pelo teclado são uma entrada só no histórico, como no dia da Agenda (E70). Não rola a página.
 */
export function useSeletorNoEndereco(valor: string, destino: (valor: string, base: URL) => string) {
  const router = useRouter();
  const minha = useRef<typeof aCaminho>(null);
  /** O endereço de antes da primeira troca pelo teclado, enquanto o foco não sai. */
  const antesDoTeclado = useRef<string | null>(null);

  const { pendente, campo } = useSeletor(valor, (novo, peloTeclado) => {
    const atual = window.location.href;
    const base = enderecoACaminho() ?? new URL(atual);
    // Uma cópia: `destino` pode mexer nos parâmetros da base.
    const endereco = destino(novo, new URL(base));
    const para = new URL(endereco, atual).href;
    if (para === base.href) return;
    const substituir = peloTeclado && antesDoTeclado.current !== null && antesDoTeclado.current !== atual;
    if (!substituir) antesDoTeclado.current = peloTeclado ? atual : null;
    aCaminho = minha.current = { de: atual, para };
    router[substituir ? "replace" : "push"](endereco, { scroll: false });
  });

  useEffect(() => {
    if (!pendente && aCaminho === minha.current) aCaminho = null;
  }, [pendente]);

  // Sem lista de dependências: a página nova chegou (o endereço mudou), e a navegação antiga não vale mais.
  // Um seletor que só some da tela (a folha de filtros do celular fechou) não apaga a que ele começou.
  useEffect(esquecerSeChegou);

  useEffect(() => {
    const aoVoltar = () => {
      aCaminho = null;
      antesDoTeclado.current = null;
    };
    window.addEventListener("popstate", aoVoltar);
    return () => {
      window.removeEventListener("popstate", aoVoltar);
      esquecerSeChegou();
    };
  }, []);

  return {
    pendente,
    campo: {
      ...campo,
      onBlur: (e: FocusEvent<HTMLSelectElement>) => {
        campo.onBlur(e);
        antesDoTeclado.current = null;
      },
    },
  };
}
