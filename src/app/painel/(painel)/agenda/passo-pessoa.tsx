"use client";

import { Search, UserPlus, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { PessoaDaBusca } from "@/lib/pessoas-atendidas/pessoas";
import { conferirPessoa, type CampoDaPessoa, type CamposPessoa } from "@/lib/pessoas-atendidas/regras";
import { cn } from "@/lib/utils";

import { acaoSalvarPessoa } from "./acoes";
import { fraseDaBusca, resumoDaPessoa, useBuscaDePessoas } from "./busca-de-pessoas";
import { CamposDaPessoa, pessoaVazia } from "./campos-da-pessoa";

/** Nome de quem foi escolhido: o titular ou um dos dependentes dele. */
export function nomeDaEscolhida(pessoa: PessoaDaBusca | null, escolhida: string | null): string {
  if (!pessoa) return "";
  if (escolhida === pessoa.id) return pessoa.nome;
  return pessoa.dependentes.find((d) => d.id === escolhida)?.nome ?? pessoa.nome;
}

/**
 * O passo “quem vai ser atendido” do Novo agendamento (E67): busca por nome, celular ou matrícula, escolha de
 * para quem (titular ou dependente) e o cadastro ali mesmo. Os ids começam com `agenda-`.
 */
export function EscolhaDaPessoa({
  pessoa,
  escolhida,
  podeCadastrar,
  erro,
  aoEscolher,
  aoTrocar,
  aoMudarEscolhida,
}: {
  pessoa: PessoaDaBusca | null;
  escolhida: string | null;
  podeCadastrar: boolean;
  erro?: string;
  aoEscolher: (pessoa: PessoaDaBusca, escolhida: string) => void;
  aoTrocar: () => void;
  aoMudarEscolhida: (id: string) => void;
}) {
  const [termo, setTermo] = React.useState("");
  const [cadastrando, setCadastrando] = React.useState(false);
  const busca = useBuscaDePessoas(termo);

  if (pessoa) return <PessoaEscolhida pessoa={pessoa} escolhida={escolhida} aoTrocar={aoTrocar} aoMudarEscolhida={aoMudarEscolhida} />;

  if (cadastrando) {
    return <CadastroRapido termo={termo} aoCancelar={() => setCadastrando(false)} aoSalvar={(p) => aoEscolher(p, p.id)} />;
  }

  const { resultados } = busca;
  return (
    <div className="flex flex-col gap-2">
      <Label id="agenda-busca-rotulo" htmlFor="agenda-busca">
        Quem vai ser atendido *
      </Label>
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-texto-terciario" />
        <Input
          id="agenda-busca"
          type="search"
          value={termo}
          autoComplete="off"
          placeholder="Nome, celular ou matrícula"
          className="pl-12"
          aria-invalid={erro ? true : undefined}
          aria-describedby="agenda-busca-ajuda"
          onChange={(e) => setTermo(e.target.value)}
        />
      </div>
      <p id="agenda-busca-ajuda" role="status" aria-live="polite" className={cn("texto-pequeno", erro ? "text-status-perigo-texto" : "text-texto-secundario")}>
        {erro ?? busca.erro ?? fraseDaBusca(busca)}
      </p>
      {resultados && resultados.length > 0 ? (
        <ul aria-label="Pessoas encontradas" className="flex flex-col overflow-hidden rounded-[14px] border border-borda-padrao">
          {resultados.map((p) => (
            <li key={p.id} className="border-b border-borda-padrao last:border-b-0">
              <button
                type="button"
                onClick={() => aoEscolher(p, p.id)}
                className="alvo-toque flex w-full flex-col items-start gap-0.5 px-4 py-3 text-left outline-none hover:bg-fundo-superficie-alt focus-visible:bg-destaque-azul-suave focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-inset"
              >
                <span className="break-words texto-corpo-destaque text-texto-primario">
                  <span className="sr-only">Escolher </span>
                  {p.nome}
                </span>
                <span className="texto-pequeno text-texto-secundario">{resumoDaPessoa(p, { comDependentes: true })}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {podeCadastrar ? (
        <Button type="button" variant="secundario" size="pequeno" onClick={() => setCadastrando(true)} className="w-fit">
          <UserPlus aria-hidden />
          Cadastrar pessoa
        </Button>
      ) : null}
    </div>
  );
}

/** A pessoa já escolhida, com “Trocar” e, se tiver dependentes, “Para quem?”. */
function PessoaEscolhida({
  pessoa,
  escolhida,
  aoTrocar,
  aoMudarEscolhida,
}: {
  pessoa: PessoaDaBusca;
  escolhida: string | null;
  aoTrocar: () => void;
  aoMudarEscolhida: (id: string) => void;
}) {
  const opcoes = [{ id: pessoa.id, nome: pessoa.nome, detalhe: "Titular" }, ...pessoa.dependentes.map((d) => ({ id: d.id, nome: d.nome, detalhe: d.parentesco }))];
  return (
    <section aria-labelledby="agenda-pessoa-titulo" className="flex flex-col gap-3">
      <h3 id="agenda-pessoa-titulo" className="texto-corpo-destaque text-texto-primario">
        Quem vai ser atendido
      </h3>
      <div className="flex items-start gap-3 rounded-[14px] bg-status-sucesso-fundo p-4">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="min-w-0 break-words texto-corpo-destaque text-texto-primario">{pessoa.nome}</p>
          <p className="texto-pequeno text-texto-secundario">{resumoDaPessoa(pessoa)}</p>
        </div>
        <Button type="button" variant="secundario" size="pequeno" onClick={aoTrocar} className="shrink-0">
          Trocar<span className="sr-only"> a pessoa</span>
        </Button>
      </div>
      {opcoes.length > 1 ? (
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend id="agenda-para-quem" className="mb-2 texto-corpo-destaque text-texto-primario">
            Para quem? *
          </legend>
          <RadioGroup aria-labelledby="agenda-para-quem" value={escolhida ?? ""} onValueChange={aoMudarEscolhida} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {opcoes.map((o) => (
              <label
                key={o.id}
                className={cn(
                  "flex min-h-14 cursor-pointer items-center gap-3 rounded-[14px] border p-3",
                  escolhida === o.id ? "border-2 border-destaque-azul bg-destaque-azul-suave" : "border-borda-forte bg-fundo-superficie",
                )}
              >
                <RadioGroupItem value={o.id} />
                <span className="flex min-w-0 flex-col">
                  <span className="break-words texto-corpo-destaque text-texto-primario">{o.nome}</span>
                  <span className="texto-pequeno text-texto-secundario">{o.detalhe}</span>
                </span>
              </label>
            ))}
          </RadioGroup>
          <p className="texto-pequeno text-texto-secundario">O limite do mês é contado por pessoa.</p>
        </fieldset>
      ) : null}
    </section>
  );
}

/** Cadastro de titular dentro do Novo agendamento: salva e já escolhe a pessoa. */
function CadastroRapido({ termo, aoCancelar, aoSalvar }: { termo: string; aoCancelar: () => void; aoSalvar: (p: PessoaDaBusca) => void }) {
  const soNumeros = /^[\d\s()+-]+$/.test(termo.trim());
  const [campos, setCampos] = React.useState<CamposPessoa>({ ...pessoaVazia(), nome: soNumeros ? "" : termo.trim(), celular: soNumeros ? termo.trim() : "" });
  const [erro, setErro] = React.useState<{ mensagem: string; campo?: CampoDaPessoa } | null>(null);
  const [gravando, setGravando] = React.useState(false);

  const salvar = async () => {
    const conferido = conferirPessoa(campos);
    if (!conferido.ok) {
      setErro({ mensagem: conferido.mensagem, campo: conferido.campo });
      document.getElementById(`agenda-nova-${conferido.campo}`)?.focus();
      return;
    }
    setGravando(true);
    const r = await acaoSalvarPessoa({ campos }).catch(() => SEM_CONEXAO);
    setGravando(false);
    if (r.tipo === "erro") {
      const campo = "campo" in r ? (r.campo as CampoDaPessoa | undefined) : undefined;
      setErro({ mensagem: r.mensagem, campo });
      if (campo) document.getElementById(`agenda-nova-${campo}`)?.focus();
      return;
    }
    const dados = conferido.dados;
    toast.success(`Cadastro salvo: ${dados.nome}.`);
    aoSalvar({ id: r.id, nome: dados.nome, celular: dados.celular, empresa: dados.empresa, matricula: dados.matricula, dependentes: [] });
  };

  return (
    <section aria-labelledby="agenda-nova-titulo" className="flex flex-col gap-4 rounded-[16px] border border-borda-padrao p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 id="agenda-nova-titulo" className="texto-corpo-destaque text-texto-primario">
          Cadastrar pessoa
        </h3>
        <Button type="button" variant="secundario" size="icone" onClick={aoCancelar} aria-label="Voltar para a busca" className="size-10">
          <X aria-hidden />
        </Button>
      </div>
      {erro && !erro.campo ? (
        <Alerta tipo="erro" titulo="Não foi possível cadastrar">
          {erro.mensagem}
        </Alerta>
      ) : null}
      <CamposDaPessoa prefixo="agenda-nova" valores={campos} erro={erro} aoMudar={(m) => setCampos((c) => ({ ...c, ...m }))} />
      <Button carregando={gravando} type="button" variant="marinho" size="pequeno" disabled={gravando} onClick={() => void salvar()} className="w-fit">
        {gravando ? "Salvando…" : "Salvar e escolher"}
      </Button>
    </section>
  );
}
