"use client";

import * as React from "react";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import type { PessoaDaBusca } from "@/lib/pessoas-atendidas/pessoas";
import { celularEmTexto } from "@/lib/pessoas-atendidas/regras";

import { acaoBuscarPessoas } from "./acoes";

/** Espera entre a última tecla e a busca (para não buscar a cada letra). */
const ESPERA_DA_BUSCA_MS = 300;

/** A partir de quantas letras a busca começa. */
const LETRAS_MINIMAS = 2;

/**
 * Busca no cadastro de pessoas atendidas por nome, celular ou matrícula (E67), com espera entre as teclas.
 * O resultado fica junto do termo buscado: enquanto o do termo atual não chega, `buscando` é verdadeiro.
 * Com `listarSemTermo`, o termo vazio lista os titulares por nome (a aba Pessoas atendidas).
 */
export function useBuscaDePessoas(termo: string, { listarSemTermo = false, recarga = 0 } = {}) {
  const limpo = termo.trim();
  const curto = limpo.length < LETRAS_MINIMAS && !(listarSemTermo && limpo === "");
  const chave = `${limpo}|${recarga}`;
  const [achados, setAchados] = React.useState<{ chave: string; pessoas: PessoaDaBusca[]; erro: string | null } | null>(null);

  React.useEffect(() => {
    if (curto) return;
    let valido = true;
    const espera = setTimeout(
      () => {
        void acaoBuscarPessoas(limpo)
          .catch(() => SEM_CONEXAO)
          .then((r) => {
            if (valido) setAchados(r.tipo === "ok" ? { chave, pessoas: r.pessoas, erro: null } : { chave, pessoas: [], erro: r.mensagem });
          });
      },
      limpo === "" ? 0 : ESPERA_DA_BUSCA_MS,
    );
    return () => {
      valido = false;
      clearTimeout(espera);
    };
  }, [limpo, curto, chave]);

  const atual = !curto && achados?.chave === chave ? achados : null;
  return {
    /** `null` com o termo curto ou enquanto busca. */
    resultados: atual?.pessoas ?? null,
    erro: atual?.erro ?? null,
    curto,
    buscando: !curto && atual === null,
  };
}

/** “3 pessoas encontradas.”, para o `aria-live` da busca. */
export function fraseDaBusca({ resultados, buscando }: { resultados: PessoaDaBusca[] | null; buscando: boolean }): string {
  if (buscando) return "Buscando…";
  if (resultados === null) return "Digite pelo menos 2 letras ou os números do celular.";
  if (resultados.length === 0) return "Ninguém encontrado com essa busca.";
  return resultados.length === 1 ? "1 pessoa encontrada." : `${resultados.length} pessoas encontradas.`;
}

/** “Viação Vitória · (77) 98888-1234 · Matrícula 123 · 2 dependentes”: a linha de apoio de um titular. */
export function resumoDaPessoa(pessoa: PessoaDaBusca, { comDependentes = false } = {}): string {
  const n = pessoa.dependentes.length;
  return [
    pessoa.empresa,
    celularEmTexto(pessoa.celular),
    pessoa.matricula ? `Matrícula ${pessoa.matricula}` : null,
    comDependentes && n ? `${n} dependente${n > 1 ? "s" : ""}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
