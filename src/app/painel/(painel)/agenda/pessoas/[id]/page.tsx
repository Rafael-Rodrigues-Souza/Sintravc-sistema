import { ArrowLeft, CalendarPlus, History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { forbidden, notFound } from "next/navigation";

import { Button } from "@/components/ui/button";
import { exigirArea } from "@/lib/acesso/sessao-da-equipe";
import { atendimentosDaPessoa } from "@/lib/agenda/historico";
import { marcaEmAlgumServico } from "@/lib/agenda/leitura";
import { diaCurto, horaFalada } from "@/lib/agenda/regras";
import { veAtendimentoNaAtividade } from "@/lib/atividade/consulta";
import { bahiaEmCampos } from "@/lib/datas";
import { pessoaPorId } from "@/lib/pessoas-atendidas/pessoas";
import { celularEmTexto } from "@/lib/pessoas-atendidas/regras";
import { pode } from "@/lib/permissoes";
import { cn } from "@/lib/utils";
import { ehUuid } from "@/lib/uuid";

import { SeloDoEstado } from "../../selo-do-estado";

export const metadata: Metadata = { title: "Pessoa atendida" };

type Aba = "dados" | "atendimentos";

/** Um dado do cadastro: rótulo e valor. */
function Dado({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="texto-pequeno text-texto-secundario">{rotulo}</dt>
      <dd className="texto-corpo break-words text-texto-primario">{children}</dd>
    </div>
  );
}

/**
 * O cadastro de uma pessoa atendida (E67, E68), com as abas Dados e Atendimentos. Atendimentos lista os que
 * quem está vendo pode abrir (o Atendimento, só os dos seus serviços: E11, RN56, filtrado no servidor); cada um
 * abre o detalhe na agenda. Sem frame no Figma (E50).
 */
export default async function PaginaPessoaAtendida({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string }> }) {
  const sessao = await exigirArea("agenda");
  const deps = { quem: sessao.quem };
  if (!pode(deps.quem, "ver", { tipo: "pessoa_atendida" })) forbidden();
  const { id } = await params;
  if (!ehUuid(id)) notFound();
  const encontrada = await pessoaPorId(id, deps);
  if (!encontrada) notFound();
  const aba: Aba = (await searchParams).aba === "atendimentos" ? "atendimentos" : "dados";
  const [atendimentos, podeAgendar] = await Promise.all([atendimentosDaPessoa(id, deps), marcaEmAlgumServico(deps)]);

  const { pessoa: titular } = encontrada;
  const dependente = titular.id === id ? null : titular.dependentes.find((d) => d.id === id)!;
  const nome = dependente?.nome ?? titular.nome;
  const endereco = `/painel/agenda/pessoas/${id}`;

  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/painel/agenda/pessoas"
        className="inline-flex min-h-11 items-center gap-2 self-start texto-pequeno font-semibold text-texto-secundario outline-none hover:text-texto-primario focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        <ArrowLeft aria-hidden className="size-4" />
        Pessoas atendidas
      </Link>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="texto-titulo-card break-words text-texto-primario">{nome}</h2>
          <p className="texto-pequeno text-texto-secundario">{dependente ? `${dependente.parentesco} de ${titular.nome}` : "Titular"}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 self-start">
          {/* Só a quem vê o atendimento na Atividade (o ADM geral, E73): os registros desta pessoa. */}
          {veAtendimentoNaAtividade(deps.quem) ? (
            <Button asChild variant="secundario" size="pequeno">
              <Link href={`/painel/atividade?atendida=${id}`}>
                <History aria-hidden />
                Ver na Atividade<span className="sr-only"> os registros de {nome}</span>
              </Link>
            </Button>
          ) : null}
          {podeAgendar ? (
            <Button asChild variant="secundario" size="pequeno">
              <Link href={`/painel/agenda?novo=1&pessoa=${id}`}>
                <CalendarPlus aria-hidden />
                Agendar<span className="sr-only"> para {nome}</span>
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      <nav aria-label={`Cadastro de ${nome}`}>
        <ul className="flex gap-6 border-b border-borda-padrao">
          {(
            [
              ["dados", "Dados", endereco],
              ["atendimentos", `Atendimentos (${atendimentos.length})`, `${endereco}?aba=atendimentos`],
            ] as const
          ).map(([chave, rotulo, href]) => (
            <li key={chave}>
              <Link
                href={href}
                aria-current={aba === chave ? "page" : undefined}
                className={cn(
                  "-mb-px flex min-h-11 min-w-11 items-center justify-center border-b-[3px] texto-navegacao whitespace-nowrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                  aba === chave ? "border-destaque-amarelo font-semibold text-texto-primario" : "border-transparent text-texto-secundario hover:text-texto-primario",
                )}
              >
                {rotulo}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {aba === "dados" ? (
        <dl className="grid grid-cols-1 gap-4 rounded-[20px] border border-borda-padrao bg-fundo-superficie p-4 sm:grid-cols-2 lg:p-6">
          {dependente ? (
            <>
              <Dado rotulo="Titular">
                <Link href={`/painel/agenda/pessoas/${titular.id}`} className="underline underline-offset-2 outline-none hover:text-destaque-azul focus-visible:ring-[3px] focus-visible:ring-ring">
                  {titular.nome}
                </Link>
              </Dado>
              <Dado rotulo="Parentesco">{dependente.parentesco}</Dado>
              <Dado rotulo="Celular">{dependente.celular ? celularEmTexto(dependente.celular) : `O do titular (${celularEmTexto(titular.celular)})`}</Dado>
            </>
          ) : (
            <>
              <Dado rotulo="Celular">{celularEmTexto(titular.celular)}</Dado>
              <Dado rotulo="Empresa">{titular.empresa ?? "—"}</Dado>
              <Dado rotulo="Matrícula">{titular.matricula ?? "—"}</Dado>
              <Dado rotulo="Dependentes">
                {titular.dependentes.length === 0 ? (
                  "Nenhum"
                ) : (
                  <ul className="flex flex-col gap-1">
                    {titular.dependentes.map((d) => (
                      <li key={d.id}>
                        <Link href={`/painel/agenda/pessoas/${d.id}`} className="underline underline-offset-2 outline-none hover:text-destaque-azul focus-visible:ring-[3px] focus-visible:ring-ring">
                          {d.nome}
                        </Link>{" "}
                        <span className="text-texto-secundario">({d.parentesco})</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Dado>
            </>
          )}
        </dl>
      ) : atendimentos.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-[20px] border border-dashed border-borda-padrao px-6 py-12 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-status-neutro-fundo text-texto-secundario">
            <CalendarPlus aria-hidden className="size-6" />
          </span>
          <p className="max-w-[480px] texto-corpo text-texto-secundario">
            {sessao.quem.perfil === "ATD" ? `${nome} não tem atendimento nos seus serviços.` : `${nome} ainda não teve atendimento.`}
          </p>
          {podeAgendar ? (
            <Button asChild variant="secundario" size="pequeno">
              <Link href={`/painel/agenda?novo=1&pessoa=${id}`}>Agendar</Link>
            </Button>
          ) : null}
        </div>
      ) : (
        <ul aria-label={`Atendimentos de ${nome}`} className="flex flex-col gap-2">
          {atendimentos.map((a) => {
            const dia = bahiaEmCampos(new Date(a.inicio)).data;
            return (
              <li key={a.id}>
                <Link
                  href={`/painel/agenda?dia=${dia}&agendamento=${a.id}`}
                  className="flex min-h-11 flex-col gap-1 rounded-[16px] border border-borda-padrao bg-fundo-superficie p-4 outline-none hover:bg-fundo-superficie-alt focus-visible:ring-[3px] focus-visible:ring-ring sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="texto-corpo-destaque text-texto-primario">{a.servico}</span>
                    <span className="texto-pequeno text-texto-secundario">
                      {diaCurto(dia)} às {horaFalada(a.inicio)}
                      {a.motivoCancelamento ? ` · Motivo: ${a.motivoCancelamento}` : ""}
                    </span>
                  </span>
                  <SeloDoEstado estado={a.estado} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
