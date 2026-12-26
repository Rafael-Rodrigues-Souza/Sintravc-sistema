"use client";

import { CalendarPlus, Pencil, Search, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DependenteDaBusca, PessoaDaBusca } from "@/lib/pessoas-atendidas/pessoas";
import { celularEmTexto } from "@/lib/pessoas-atendidas/regras";

import { resumoDaPessoa } from "../busca-de-pessoas";
import { pessoaVazia } from "../campos-da-pessoa";
import { FormularioPessoa, type PessoaEmEdicao } from "./formulario-pessoa";

/** Espera entre a última tecla e a busca (para não buscar a cada letra). */
const ESPERA_DA_BUSCA_MS = 300;

/** Quantos titulares a busca devolve no máximo (igual a `buscarPessoas`). */
const MAXIMO_DA_LISTA = 20;

const agendarPara = (id: string) => `/painel/agenda?novo=1&pessoa=${id}`;

/** O nome abre o cadastro da pessoa, com as abas Dados e Atendimentos (E68). */
function NomeDaPessoa({ id, nome, destaque = false }: { id: string; nome: string; destaque?: boolean }) {
  return (
    <Link
      href={`/painel/agenda/pessoas/${id}`}
      className={`alvo-toque break-words ${destaque ? "texto-corpo-destaque" : "texto-corpo"} text-texto-primario underline-offset-2 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring`}
    >
      {nome}
    </Link>
  );
}

/**
 * A lista de pessoas atendidas (E67). A busca fica no endereço (`?busca=`), então voltar e recarregar
 * mantêm o resultado. Cada titular aparece com os dependentes logo abaixo. Computador: tabela; celular e
 * tablet em pé: cartões (E50).
 */
export function AreaPessoas({
  busca,
  pessoas,
  podeCadastrar,
  podeEditar,
  podeAgendar,
}: {
  busca: string;
  pessoas: PessoaDaBusca[];
  podeCadastrar: boolean;
  podeEditar: boolean;
  podeAgendar: boolean;
}) {
  const router = useRouter();
  const caminho = usePathname();
  const [termo, setTermo] = React.useState(busca);
  const [buscando, iniciarBusca] = React.useTransition();
  const [emEdicao, setEmEdicao] = React.useState<PessoaEmEdicao | null>(null);
  const origem = React.useRef<HTMLElement | null>(null);

  // O endereço mudou por fora (voltar, avançar): o campo acompanha. A busca que esta tela mandou, não.
  const [enviada, setEnviada] = React.useState(busca);
  const [buscaVista, setBuscaVista] = React.useState(busca);
  if (busca !== buscaVista) {
    setBuscaVista(busca);
    if (busca !== enviada) {
      setEnviada(busca);
      setTermo(busca);
    }
  }

  // A busca vai para o endereço depois de uma pausa na digitação.
  React.useEffect(() => {
    const limpo = termo.trim();
    if (limpo === busca.trim()) return;
    const espera = setTimeout(() => {
      setEnviada(limpo);
      iniciarBusca(() => router.replace(limpo ? `${caminho}?busca=${encodeURIComponent(limpo)}` : caminho, { scroll: false }));
    }, ESPERA_DA_BUSCA_MS);
    return () => clearTimeout(espera);
  }, [termo, busca, caminho, router]);

  const abrir = (gatilho: HTMLElement, pedido: PessoaEmEdicao) => {
    origem.current = gatilho;
    setEmEdicao(pedido);
  };
  const novoTitular = (e: React.MouseEvent<HTMLElement>) => {
    const soNumeros = /^[\d\s()+-]+$/.test(termo.trim());
    abrir(e.currentTarget, { modo: "novo", campos: { ...pessoaVazia(), nome: soNumeros ? "" : termo.trim(), celular: soNumeros ? termo.trim() : "" } });
  };
  const acoes: AcoesDaPessoa = {
    podeEditar,
    podeCadastrar,
    podeAgendar,
    editarTitular: (gatilho, p) =>
      abrir(gatilho, {
        modo: "editar",
        id: p.id,
        campos: { nome: p.nome, celular: celularEmTexto(p.celular), empresa: p.empresa ?? "", matricula: p.matricula ?? "", titularId: null, parentesco: "" },
      }),
    editarDependente: (gatilho, titular, d) =>
      abrir(gatilho, {
        modo: "editar",
        id: d.id,
        campos: { nome: d.nome, celular: celularEmTexto(d.celular), empresa: "", matricula: "", titularId: titular.id, parentesco: d.parentesco },
      }),
    acrescentarDependente: (gatilho, titular) => abrir(gatilho, { modo: "dependente", titular: titular.nome, campos: pessoaVazia(titular.id) }),
  };

  const temBusca = busca.trim() !== "";
  const situacao = buscando
    ? "Buscando…"
    : pessoas.length === 0
      ? temBusca
        ? "Ninguém encontrado com essa busca."
        : "Ninguém cadastrado ainda."
      : `${pessoas.length === 1 ? `1 titular${temBusca ? " encontrado" : ""}` : `${pessoas.length} titulares${temBusca ? " encontrados" : ""}`}${pessoas.length >= MAXIMO_DA_LISTA ? `. Mostrando os ${MAXIMO_DA_LISTA} primeiros: busque para achar outros.` : "."}`;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 flex-col gap-2 lg:w-[420px]">
          <label htmlFor="pessoas-busca" className="texto-pequeno font-semibold text-texto-primario">
            Buscar pessoa
          </label>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-texto-terciario" />
            <Input
              id="pessoas-busca"
              type="search"
              value={termo}
              autoComplete="off"
              placeholder="Nome, celular ou matrícula"
              className="pl-12"
              aria-describedby="pessoas-situacao"
              onChange={(e) => setTermo(e.target.value)}
            />
          </div>
        </div>
        {podeCadastrar ? (
          <Button className="shrink-0 rounded-full" onClick={novoTitular}>
            <UserPlus aria-hidden />
            Cadastrar pessoa
          </Button>
        ) : null}
      </div>
      <p id="pessoas-situacao" role="status" aria-live="polite" className="-mt-2 texto-pequeno text-texto-secundario">
        {situacao}
      </p>

      {pessoas.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-[20px] border border-dashed border-borda-padrao px-6 py-12 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-status-neutro-fundo text-texto-secundario">
            <Users aria-hidden className="size-6" />
          </span>
          <p className="max-w-[480px] texto-corpo text-texto-secundario">
            {temBusca ? "Ninguém encontrado com essa busca. Confira o nome, o celular ou a matrícula." : "Ninguém cadastrado ainda. Cadastre aqui ou no Novo agendamento."}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {temBusca ? (
              <Button variant="secundario" size="pequeno" onClick={() => setTermo("")}>
                Limpar a busca
              </Button>
            ) : null}
            {podeCadastrar ? (
              <Button variant="secundario" size="pequeno" onClick={novoTitular}>
                <UserPlus aria-hidden />
                Cadastrar pessoa
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          {/* Computador: tabela (sem frame no Figma, E50). Abaixo de xl as colunas não cabem com os botões. */}
          <div className="hidden overflow-hidden rounded-[20px] border border-borda-padrao bg-fundo-superficie xl:block">
            {/* Celular e Matrícula só com a largura do texto: a 1280 px, o espaço fica para o nome (E97). */}
            <table className="w-full">
              <caption className="sr-only">Pessoas atendidas</caption>
              <thead className="bg-fundo-superficie-alt">
                <tr className="texto-etiqueta text-texto-terciario uppercase">
                  <th scope="col" className="px-6 py-3 text-left font-semibold">
                    Nome
                  </th>
                  <th scope="col" className="w-[1%] px-3 py-3 text-left font-semibold">
                    Celular
                  </th>
                  <th scope="col" className="px-3 py-3 text-left font-semibold">
                    Empresa
                  </th>
                  <th scope="col" className="w-[1%] px-3 py-3 text-left font-semibold">
                    Matrícula
                  </th>
                  <th scope="col" className="w-[1%] px-6 py-3">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              {pessoas.map((p) => (
                <tbody key={p.id} data-testid="linha-pessoa" className="border-t border-borda-padrao">
                  <tr>
                    <th scope="row" className="px-6 py-4 text-left align-top">
                      <NomeDaPessoa id={p.id} nome={p.nome} destaque />
                      <span className="block texto-pequeno font-normal text-texto-secundario">Titular</span>
                    </th>
                    <td className="px-3 py-4 align-top texto-pequeno text-texto-primario tabular-nums whitespace-nowrap">{celularEmTexto(p.celular)}</td>
                    <td className="px-3 py-4 align-top texto-pequeno break-words text-texto-primario">{p.empresa}</td>
                    <td className="px-3 py-4 align-top texto-pequeno text-texto-primario whitespace-nowrap">{p.matricula ?? "—"}</td>
                    <td className="px-6 py-3 align-top">
                      <BotoesDoTitular pessoa={p} acoes={acoes} />
                    </td>
                  </tr>
                  {p.dependentes.map((d) => (
                    <tr key={d.id} data-testid="linha-dependente" className="bg-fundo-superficie-alt/50">
                      <th scope="row" className="py-3 pr-3 pl-12 text-left align-top font-normal">
                        <NomeDaPessoa id={d.id} nome={d.nome} />
                        <span className="block texto-pequeno text-texto-secundario">
                          {d.parentesco}
                          <span className="sr-only"> de {p.nome}</span>
                        </span>
                      </th>
                      <td className="px-3 py-3 align-top texto-pequeno text-texto-primario tabular-nums whitespace-nowrap">
                        {d.celular ? celularEmTexto(d.celular) : <span className="text-texto-terciario">O do titular</span>}
                      </td>
                      <td className="px-3 py-3" />
                      <td className="px-3 py-3" />
                      <td className="px-6 py-2 align-top">
                        <BotoesDoDependente titular={p} dependente={d} acoes={acoes} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>

          {/* Celular, tablet e notebook: cartões (E50), em duas colunas a partir de lg. */}
          <ul className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 xl:hidden">
            {pessoas.map((p) => (
              <li key={p.id} data-testid="cartao-pessoa" className="flex flex-col gap-3 rounded-[20px] border border-borda-padrao bg-fundo-superficie p-4">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="break-words"><NomeDaPessoa id={p.id} nome={p.nome} destaque /></p>
                  <p className="texto-pequeno break-words text-texto-secundario">{resumoDaPessoa(p)}</p>
                </div>
                <BotoesDoTitular pessoa={p} acoes={acoes} />
                {p.dependentes.length > 0 ? (
                  <ul aria-label={`Dependentes de ${p.nome}`} className="flex flex-col gap-2 border-t border-borda-padrao pt-3">
                    {p.dependentes.map((d) => (
                      <li key={d.id} data-testid="cartao-dependente" className="flex flex-col gap-2 rounded-[14px] bg-fundo-superficie-alt p-3">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <p className="break-words"><NomeDaPessoa id={d.id} nome={d.nome} /></p>
                          <p className="texto-pequeno text-texto-secundario">
                            {d.parentesco}
                            {d.celular ? ` · ${celularEmTexto(d.celular)}` : ""}
                          </p>
                        </div>
                        <BotoesDoDependente titular={p} dependente={d} acoes={acoes} />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}

      {emEdicao ? (
        <FormularioPessoa
          key={emEdicao.modo === "editar" ? emEdicao.id : emEdicao.modo}
          emEdicao={emEdicao}
          origem={origem}
          aoFechar={() => setEmEdicao(null)}
          aoSalvar={() => {
            setEmEdicao(null);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

type AcoesDaPessoa = {
  podeEditar: boolean;
  podeCadastrar: boolean;
  podeAgendar: boolean;
  editarTitular: (gatilho: HTMLElement, pessoa: PessoaDaBusca) => void;
  editarDependente: (gatilho: HTMLElement, titular: PessoaDaBusca, dependente: DependenteDaBusca) => void;
  acrescentarDependente: (gatilho: HTMLElement, titular: PessoaDaBusca) => void;
};

const CLASSE_DOS_BOTOES = "flex flex-wrap gap-2 xl:flex-nowrap xl:justify-end";

/** Na tabela de um notebook (xl a 2xl), os botões ficam só com o texto, para o nome caber em menos linhas (E97). */
const ICONE_COM_FOLGA = "xl:max-2xl:hidden";

function BotoesDoTitular({ pessoa, acoes }: { pessoa: PessoaDaBusca; acoes: AcoesDaPessoa }) {
  return (
    <div className={CLASSE_DOS_BOTOES}>
      {acoes.podeAgendar ? (
        <Button asChild variant="secundario" size="pequeno">
          <Link href={agendarPara(pessoa.id)}>
            <CalendarPlus aria-hidden className={ICONE_COM_FOLGA} />
            Agendar<span className="sr-only"> para {pessoa.nome}</span>
          </Link>
        </Button>
      ) : null}
      {acoes.podeEditar ? (
        <Button variant="secundario" size="pequeno" onClick={(e) => acoes.editarTitular(e.currentTarget, pessoa)}>
          <Pencil aria-hidden className={ICONE_COM_FOLGA} />
          Editar<span className="sr-only"> {pessoa.nome}</span>
        </Button>
      ) : null}
      {acoes.podeCadastrar ? (
        <Button variant="secundario" size="pequeno" onClick={(e) => acoes.acrescentarDependente(e.currentTarget, pessoa)}>
          <UserPlus aria-hidden />
          Dependente<span className="sr-only"> de {pessoa.nome}</span>
        </Button>
      ) : null}
    </div>
  );
}

function BotoesDoDependente({ titular, dependente, acoes }: { titular: PessoaDaBusca; dependente: DependenteDaBusca; acoes: AcoesDaPessoa }) {
  return (
    <div className={CLASSE_DOS_BOTOES}>
      {acoes.podeAgendar ? (
        <Button asChild variant="secundario" size="pequeno">
          <Link href={agendarPara(dependente.id)}>
            <CalendarPlus aria-hidden className={ICONE_COM_FOLGA} />
            Agendar<span className="sr-only"> para {dependente.nome}</span>
          </Link>
        </Button>
      ) : null}
      {acoes.podeEditar ? (
        <Button variant="secundario" size="pequeno" onClick={(e) => acoes.editarDependente(e.currentTarget, titular, dependente)}>
          <Pencil aria-hidden className={ICONE_COM_FOLGA} />
          Editar<span className="sr-only"> {dependente.nome}</span>
        </Button>
      ) : null}
    </div>
  );
}
