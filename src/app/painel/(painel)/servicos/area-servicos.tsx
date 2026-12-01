"use client";

import { Briefcase, Lock, MapPin, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { IconeDoServico } from "@/components/icone-do-servico";
import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Button } from "@/components/ui/button";
import { duracaoEmTexto, limiteEmTexto, resumoDosHorarios } from "@/lib/servicos/regras";
import type { ResponsavelDoServico, ServicoDoPainel } from "@/lib/servicos/servicos";
import { cn } from "@/lib/utils";

import { Interruptor } from "@/components/painel/interruptor";
import { acaoSalvarServico } from "./acoes";
import { camposDoServico, FormularioServico } from "./formulario-servico";

/**
 * Serviços e horários (E66; Figma 200:30880, 191:25671 e o mobile 245:37404). Um cartão por serviço,
 * em ordem de nome. O ADM liga e desliga “Aparece no site” na própria lista e edita tudo; o ATD edita
 * os horários dos seus; o resto fica em “Somente consulta”.
 */
export function AreaServicos({
  servicos,
  responsaveis,
  pessoaId,
  podeCriar,
}: {
  servicos: ServicoDoPainel[];
  responsaveis: ResponsavelDoServico[];
  pessoaId: string;
  podeCriar: boolean;
}) {
  const router = useRouter();
  const [formAberto, setFormAberto] = React.useState(false);
  const [emEdicao, setEmEdicao] = React.useState<ServicoDoPainel | null>(null);
  const [mudandoSite, setMudandoSite] = React.useState<string | null>(null);
  // O botão que abriu o formulário: ao fechar, o foco volta para ele.
  const origem = React.useRef<HTMLElement | null>(null);

  const abrir = (s: ServicoDoPainel | null) => {
    origem.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEmEdicao(s);
    setFormAberto(true);
  };
  const novo = () => abrir(null);
  const editar = (s: ServicoDoPainel) => abrir(s);

  const mudarSite = async (s: ServicoDoPainel, abertoNoSite: boolean) => {
    setMudandoSite(s.id);
    const r = await acaoSalvarServico({ id: s.id, campos: { ...camposDoServico(s), abertoNoSite } }).catch(() => SEM_CONEXAO);
    setMudandoSite(null);
    if (r.tipo === "erro") {
      toast.error(r.mensagem, { duration: Infinity, closeButton: true });
      return;
    }
    toast.success(abertoNoSite ? `${s.nome} aparece na página Benefícios` : `${s.nome} saiu do site. Só a equipe vê.`);
    router.refresh();
  };

  const subtitulo = podeCriar
    ? "Os serviços do sindicato que aparecem em Sindicato › Benefícios. Você cria e altera todos e define os responsáveis."
    : servicos.some((s) => s.pode.funcionamento)
      ? "Você altera duração, dias, horários e local dos seus serviços. Nome, responsável e limite são definidos pelo Administrador geral."
      : "Você consulta todos os serviços. Quem altera é o Administrador geral e, nos horários, o Atendimento responsável.";

  return (
    <div className="flex flex-1 flex-col gap-5 px-4 pt-5 pb-12 lg:gap-6 lg:px-10 lg:pt-8">
      <header className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="texto-titulo-card-grande text-texto-primario">Serviços</h1>
          <p className="max-w-[720px] texto-corpo text-texto-secundario">{subtitulo}</p>
        </div>
        {podeCriar ? (
          <Button onClick={novo} aria-label="Novo serviço" className="shrink-0 rounded-full">
            <Plus aria-hidden />
            <span aria-hidden>
              Novo<span className="hidden lg:inline"> serviço</span>
            </span>
          </Button>
        ) : null}
      </header>

      {servicos.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-[20px] border border-dashed border-borda-padrao px-6 py-12 text-center lg:max-w-[880px]">
          <span className="flex size-14 items-center justify-center rounded-full bg-status-neutro-fundo text-texto-secundario">
            <Briefcase aria-hidden className="size-6" />
          </span>
          <p className="texto-corpo text-texto-secundario">
            {podeCriar ? "Nenhum serviço cadastrado ainda." : "Nenhum serviço cadastrado ainda. Quem cadastra é o Administrador geral."}
          </p>
          {podeCriar ? (
            <Button variant="secundario" size="pequeno" onClick={novo}>
              <Plus aria-hidden />
              Novo serviço
            </Button>
          ) : null}
        </div>
      ) : (
        <ul aria-label="Serviços do sindicato" className="flex flex-col gap-4 lg:max-w-[880px]">
          {servicos.map((s) => (
            <CartaoDoServico
              key={s.id}
              servico={s}
              pessoaId={pessoaId}
              mudandoSite={mudandoSite === s.id}
              aoEditar={() => editar(s)}
              aoMudarSite={(v) => void mudarSite(s, v)}
            />
          ))}
        </ul>
      )}

      <FormularioServico
        aberto={formAberto}
        aoMudar={setFormAberto}
        servico={emEdicao}
        responsaveis={responsaveis}
        pessoaId={pessoaId}
        origem={origem}
        aoSalvar={() => {
          setFormAberto(false);
          router.refresh();
        }}
      />
    </div>
  );
}

/** Um selo curto, sem caixa alta, numa linha (padrão do E64). */
function Selo({ children, tom = "neutro" }: { children: React.ReactNode; tom?: "neutro" | "sucesso" | "azul" }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 texto-pequeno font-semibold whitespace-nowrap",
        tom === "sucesso" && "bg-status-sucesso-fundo text-status-sucesso-texto",
        tom === "azul" && "bg-destaque-azul-suave text-destaque-azul",
        // O contorno separa o selo do cartão “Somente consulta”, que tem o mesmo fundo cinza.
        tom === "neutro" && "bg-status-neutro-fundo text-status-neutro-texto ring-1 ring-borda-padrao ring-inset",
      )}
    >
      {children}
    </span>
  );
}

function CartaoDoServico({
  servico: s,
  pessoaId,
  mudandoSite,
  aoEditar,
  aoMudarSite,
}: {
  servico: ServicoDoPainel;
  pessoaId: string;
  mudandoSite: boolean;
  aoEditar: () => void;
  aoMudarSite: (abertoNoSite: boolean) => void;
}) {
  const horarios = resumoDosHorarios(s.horarios);
  const podeEditar = s.pode.funcionamento || s.pode.cadastro;
  const soConsulta = !podeEditar;
  const nomes = s.responsaveis.map((r) => (r.id === pessoaId ? `${r.nome} (você)` : r.nome));
  const idTitulo = `servico-${s.id}-titulo`;

  return (
    <li
      data-testid="cartao-servico"
      aria-labelledby={idTitulo}
      className={cn(
        "flex flex-col gap-4 rounded-[20px] border border-borda-padrao p-4 sm:flex-row sm:items-start sm:p-5",
        soConsulta ? "bg-fundo-superficie-alt" : "bg-fundo-superficie",
      )}
    >
      <div className="flex min-w-0 flex-1 gap-4">
        <span className="hidden size-11 shrink-0 items-center justify-center rounded-full bg-destaque-azul-suave text-destaque-azul sm:flex">
          <IconeDoServico nome={s.icone} className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={idTitulo} className="min-w-0 break-words texto-titulo-card text-texto-primario">
              {s.nome}
            </h2>
            {s.indisponivel ? <Selo>Indisponível</Selo> : null}
            {soConsulta ? <Selo>Somente consulta</Selo> : null}
          </div>
          <p className="texto-pequeno text-texto-secundario">{horarios.length ? horarios.join(" · ") : "Sem dias e horários"}</p>
          <ul aria-label="Regras do serviço" className="flex flex-wrap gap-2">
            <li>
              <Selo tom="azul">{duracaoEmTexto(s.duracaoMin)}</Selo>
            </li>
            <li>
              <Selo tom="azul">{s.capacidade === 1 ? "1 por horário" : `${s.capacidade} ao mesmo tempo`}</Selo>
            </li>
            <li>
              <Selo tom="azul">{limiteEmTexto(s.limiteMensal)}</Selo>
            </li>
          </ul>
          {s.local ? (
            <p className="flex items-start gap-1.5 texto-pequeno text-texto-secundario">
              <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 break-words">{s.local}</span>
            </p>
          ) : null}
          <p className="flex items-start gap-1.5 texto-pequeno text-texto-secundario">
            {soConsulta ? <Lock aria-hidden className="mt-0.5 size-4 shrink-0" /> : null}
            <span className="min-w-0 break-words">
              {nomes.length === 0 ? "Sem responsável" : `${nomes.length === 1 ? "Responsável" : "Responsáveis"}: ${nomes.join(", ")}`}
            </span>
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 border-t border-borda-padrao pt-3 sm:justify-end sm:border-t-0 sm:pt-0">
        {s.pode.site ? (
          <div className="flex items-center gap-2.5">
            <Interruptor
              ligado={s.abertoNoSite}
              rotuloId={`${s.id}-site`}
              desativado={mudandoSite}
              aoMudar={aoMudarSite}
            />
            <span id={`${s.id}-site`} className="texto-pequeno text-texto-secundario">
              <span className="sr-only">{s.nome}: </span>Aparece no site
            </span>
          </div>
        ) : (
          <Selo tom={s.abertoNoSite ? "sucesso" : "neutro"}>{s.abertoNoSite ? "No site" : "Fora do site"}</Selo>
        )}
        {podeEditar ? (
          <Button variant="secundario" size="pequeno" onClick={aoEditar} className="shrink-0">
            <Pencil aria-hidden />
            {s.pode.cadastro ? "Editar" : "Editar horários"}
            <span className="sr-only"> {s.nome}</span>
          </Button>
        ) : null}
      </div>
    </li>
  );
}
