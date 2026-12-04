"use client";

import Link from "next/link";
import * as React from "react";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { PendenteDaLista } from "@/lib/agenda/pendentes";
import { horarioDoHistorico } from "@/lib/agenda/textos-do-historico";

import { acaoListarPendentes } from "./acoes";
import { PainelLateral } from "./painel-lateral";

/**
 * “N atendimentos com presença pendente” (Figma 244:37671, RN30, E68), contados no servidor (`contarPendentes`).
 * Na Agenda, “Ver pendentes” abre a lista ali mesmo (`aoVer`); nos Relatórios (E69), leva à Agenda (`href`).
 */
export function FaixaDePendentes({ total, ...acao }: { total: number } & ({ aoVer: () => void } | { href: string })) {
  if (total === 0) return null;
  return (
    <Alerta tipo="aviso" titulo={total === 1 ? "1 atendimento com presença pendente" : `${total} atendimentos com presença pendente`}>
      <span className="flex flex-col items-start gap-2">
        <span>Às 23h59, quem ficou sem Atendido ou Faltou vira “Pendente de registro” e fica fora do relatório até ser resolvido.</span>
        {"href" in acao ? (
          <Button asChild variant="secundario" size="pequeno">
            <Link href={acao.href}>Ver pendentes</Link>
          </Button>
        ) : (
          <Button type="button" variant="secundario" size="pequeno" onClick={acao.aoVer}>
            Ver pendentes
          </Button>
        )}
      </span>
    </Alerta>
  );
}

/** A lista dos pendentes que a pessoa resolve, do mais antigo ao mais novo; cada um abre o detalhe. */
export function PainelDePendentes({ aoFechar, aoAbrir }: { aoFechar: () => void; aoAbrir: (id: string) => void }) {
  const [aberto, setAberto] = React.useState(true);
  const [lista, setLista] = React.useState<{ pendentes: PendenteDaLista[]; erro: string | null } | null>(null);

  React.useEffect(() => {
    let valido = true;
    void acaoListarPendentes()
      .catch(() => SEM_CONEXAO)
      .then((r) => {
        if (valido) setLista(r.tipo === "erro" ? { pendentes: [], erro: r.mensagem } : { pendentes: r.pendentes, erro: null });
      });
    return () => {
      valido = false;
    };
  }, []);

  const fechar = () => {
    setAberto(false);
    aoFechar();
  };

  return (
    <PainelLateral
      aberto={aberto}
      aoMudar={(v) => (v ? setAberto(true) : fechar())}
      titulo="Presença pendente"
      descricao="Abra cada atendimento e registre Atendido ou Faltou."
      aoEnviar={() => undefined}
      botoes={
        <Button type="button" variant="secundario" onClick={fechar} className="h-auto min-h-11 flex-1 sm:flex-none">
          Fechar
        </Button>
      }
    >
      {lista === null ? (
        <div role="status" aria-label="Carregando" className="flex flex-col gap-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : lista.erro ? (
        <Alerta tipo="erro" titulo="Não foi possível carregar">
          {lista.erro}
        </Alerta>
      ) : lista.pendentes.length === 0 ? (
        <p className="texto-corpo text-texto-secundario">Nenhuma presença pendente. Tudo em dia.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-borda-padrao">
          {lista.pendentes.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => aoAbrir(p.id)}
                className="alvo-toque flex w-full flex-col items-start gap-0.5 rounded-[10px] py-3 text-left outline-none hover:bg-fundo-superficie-alt focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <span className="break-words texto-corpo-destaque text-texto-primario">{p.pessoa}</span>
                <span className="texto-pequeno text-texto-secundario">
                  {p.servico} · {horarioDoHistorico(p.inicio)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </PainelLateral>
  );
}
