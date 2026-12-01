"use client";

import { Info, Search, UserPlus, X } from "lucide-react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import * as React from "react";
import { toast } from "sonner";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import type { ServicoDaAgenda, UsoDaPessoa } from "@/lib/agenda/leitura";
import { diaCurto, horaDaGrade, horaFalada, MOTIVO_EXCECAO_MAXIMO, NOME_DA_ORIGEM, ORIGENS_DA_EQUIPE, type OrigemDaEquipe } from "@/lib/agenda/regras";
import { bahiaEmCampos } from "@/lib/datas";
import type { PessoaDaBusca } from "@/lib/pessoas-atendidas/pessoas";
import { celularEmTexto, conferirPessoa, type CampoDaPessoa, type CamposPessoa } from "@/lib/pessoas-atendidas/regras";
import { cn } from "@/lib/utils";

import { acaoAgendar, acaoBuscarPessoas, acaoHorariosLivres, acaoSalvarPessoa } from "./acoes";
import type { PedidoDeNovo } from "./area-agenda";
import { CamposDaPessoa, pessoaVazia } from "./campos-da-pessoa";
import { PainelLateral } from "./painel-lateral";

const CLASSE_DO_SELETOR =
  "h-[52px] w-full rounded-[14px] border border-borda-forte bg-fundo-superficie px-4 texto-corpo text-texto-primario outline-none focus-visible:border-destaque-azul focus-visible:ring-[4px] focus-visible:ring-destaque-azul/15 disabled:cursor-not-allowed disabled:opacity-60";

/** Espera entre a última tecla e a busca (para não buscar a cada letra). */
const ESPERA_DA_BUSCA_MS = 300;

type Erro = { mensagem: string; campo?: "pessoa" | "servico" | "dia" | "horario" | "motivo" | CampoDaPessoa };

/**
 * Novo agendamento pela equipe (E67, RF59, RF60; Figma 193:29683 e a exceção 243:36540). Busca a pessoa
 * por nome, celular ou matrícula (ou cadastra ali mesmo), escolhe para quem (titular ou dependente), o
 * serviço, o dia, um horário livre e como a pessoa pediu (balcão ou telefone). A tela avisa antes o que
 * impede (1 ativo, limite do mês); quem decide é o servidor, na mesma transação.
 */
export function NovoAgendamento({
  pedido,
  servicos,
  hoje,
  ultimoDia,
  podeCadastrarPessoa,
  aoFechar,
  aoMarcar,
}: {
  pedido: PedidoDeNovo;
  /** Só os serviços em que a pessoa marca e que estão disponíveis. */
  servicos: ServicoDaAgenda[];
  hoje: string;
  ultimoDia: string;
  podeCadastrarPessoa: boolean;
  aoFechar: () => void;
  /** Depois de marcar, com o dia do atendimento, para a agenda ir até ele. */
  aoMarcar: (dia: string) => void;
}) {
  const servicoInicial = servicos.some((s) => s.id === pedido.servicoId) ? pedido.servicoId! : (servicos.length === 1 ? servicos[0]!.id : "");
  const diaInicial = pedido.inicio ? bahiaEmCampos(new Date(pedido.inicio)).data : pedido.dia && pedido.dia >= hoje && pedido.dia <= ultimoDia ? pedido.dia : hoje;

  const [aberto, setAberto] = React.useState(true);
  const [pessoa, setPessoa] = React.useState<PessoaDaBusca | null>(pedido.pessoa?.pessoa ?? null);
  const [escolhida, setEscolhida] = React.useState<string | null>(pedido.pessoa?.escolhida ?? null);
  const [servicoId, setServicoId] = React.useState(servicoInicial);
  const [dia, setDia] = React.useState(diaInicial);
  const [inicio, setInicio] = React.useState<string | null>(pedido.inicio);
  const [origem, setOrigem] = React.useState<OrigemDaEquipe>("balcao");
  const [pedirExcecao, setPedirExcecao] = React.useState(false);
  const [motivo, setMotivo] = React.useState("");
  const [erro, setErro] = React.useState<Erro | null>(null);
  const [gravando, setGravando] = React.useState(false);
  // Sobe quando um horário lota na hora de confirmar: pede a lista de novo.
  const [recarga, setRecarga] = React.useState(0);

  const servico = servicos.find((s) => s.id === servicoId);

  // Horários livres e o uso da pessoa, a cada troca de serviço, dia ou pessoa. O resultado fica junto da
  // chave do pedido: resposta de um pedido antigo não aparece, e enquanto a nova não chega é “Carregando”.
  const chave = servicoId && dia ? `${servicoId}|${dia}|${escolhida ?? ""}|${recarga}` : null;
  const [carregado, setCarregado] = React.useState<{ chave: string; horarios: { inicio: string; vagas: number }[]; uso: UsoDaPessoa | null } | null>(null);
  const horarios = chave === null ? null : carregado?.chave === chave ? carregado.horarios : null;
  const uso = chave !== null && carregado?.chave === chave ? carregado.uso : null;

  React.useEffect(() => {
    if (chave === null) return;
    let valido = true;
    void acaoHorariosLivres({ servicoId, dia, pessoaAtendidaId: escolhida })
      .catch(() => SEM_CONEXAO)
      .then((r) => {
        if (!valido) return;
        if (r.tipo === "erro") {
          setErro({ mensagem: r.mensagem });
          setCarregado({ chave, horarios: [], uso: null });
          return;
        }
        setCarregado({ chave, horarios: r.horarios, uso: r.uso });
        // O horário escolhido sumiu (lotou ou passou): a pessoa escolhe outro.
        setInicio((atual) => (atual && r.horarios.some((h) => h.inicio === atual) ? atual : null));
      });
    return () => {
      valido = false;
    };
  }, [chave, servicoId, dia, escolhida]);

  const limiteAtingido = !!uso && uso.limiteMensal !== null && uso.usadosNoMes >= uso.limiteMensal;
  // Com um horário ativo no serviço (RN25) não há exceção: o botão fica travado e o motivo não aparece.
  const precisaMotivo = !uso?.ativoEm && (limiteAtingido || pedirExcecao);
  const nomeEscolhida = !pessoa ? "" : escolhida === pessoa.id ? pessoa.nome : (pessoa.dependentes.find((d) => d.id === escolhida)?.nome ?? pessoa.nome);

  // Ao fechar, o foco volta para o botão “Novo agendamento” (o painel abre pelo endereço, sem gatilho do Radix).
  const voltarFoco = React.useRef<HTMLElement | null>(null);
  const fechar = () => {
    voltarFoco.current = document.getElementById("agenda-novo");
    setAberto(false);
    aoFechar();
  };

  const focar = (id: string) => document.getElementById(id)?.focus();

  const confirmar = async () => {
    if (!escolhida) return falhar({ mensagem: "Busque e escolha a pessoa que vai ser atendida.", campo: "pessoa" }, "agenda-busca");
    if (!servicoId) return falhar({ mensagem: "Escolha o serviço.", campo: "servico" }, "agenda-servico");
    if (!inicio) return falhar({ mensagem: "Escolha um horário livre.", campo: "horario" }, "agenda-horarios");
    if (precisaMotivo && motivo.trim() === "") return falhar({ mensagem: "Escreva o motivo da exceção ao limite.", campo: "motivo" }, "agenda-motivo");
    setGravando(true);
    setErro(null);
    const r = await acaoAgendar({ servicoId, pessoaAtendidaId: escolhida, inicio, origem, excecao: precisaMotivo ? { motivo } : undefined }).catch(() => SEM_CONEXAO);
    setGravando(false);
    if (r.tipo === "erro") {
      const codigo = "codigo" in r ? r.codigo : undefined;
      if (codigo === "limite" || codigo === "motivo") {
        setPedirExcecao(true);
        return falhar({ mensagem: r.mensagem, campo: "motivo" }, "agenda-motivo");
      }
      if (codigo === "lotado" || codigo === "horario_invalido") {
        // Atualiza a lista: o horário que lotou some.
        setInicio(null);
        setRecarga((n) => n + 1);
        return falhar({ mensagem: r.mensagem, campo: "horario" }, "agenda-horarios");
      }
      return setErro({ mensagem: r.mensagem });
    }
    toast.success(`Marcado: ${nomeEscolhida}, ${servico?.nome}, ${diaCurto(dia)} às ${horaFalada(inicio)}.`);
    setAberto(false);
    aoMarcar(dia);
  };

  function falhar(e: Erro, alvo: string) {
    setErro(e);
    requestAnimationFrame(() => focar(alvo));
  }

  const erroNo = (campo: Erro["campo"]) => (erro && erro.campo === campo ? erro.mensagem : undefined);
  const ajudaDoErro = (campo: Erro["campo"], id: string) =>
    erroNo(campo) ? (
      <p id={id} className="texto-pequeno text-status-perigo-texto">
        {erroNo(campo)}
      </p>
    ) : null;

  return (
    <PainelLateral
      aberto={aberto}
      aoMudar={(v) => (v ? setAberto(true) : fechar())}
      origem={voltarFoco}
      titulo="Novo agendamento"
      descricao="Para quem pede no balcão ou pelo telefone. A recepção confere a filiação na hora."
      aoEnviar={() => void confirmar()}
      botoes={
        <>
          <Button type="button" variant="secundario" disabled={gravando} onClick={fechar} className="flex-1 sm:flex-none">
            Cancelar
          </Button>
          <Button type="submit" disabled={gravando || !!uso?.ativoEm} className="flex-1 sm:flex-none">
            {gravando ? "Marcando…" : precisaMotivo ? "Confirmar com exceção" : "Confirmar agendamento"}
          </Button>
        </>
      }
    >
      {erro && !erro.campo ? (
        <Alerta tipo="erro" titulo="Não foi possível marcar">
          {erro.mensagem}
        </Alerta>
      ) : null}

      <EscolhaDaPessoa
        pessoa={pessoa}
        escolhida={escolhida}
        podeCadastrar={podeCadastrarPessoa}
        erro={erroNo("pessoa")}
        aoEscolher={(p, id) => {
          setPessoa(p);
          setEscolhida(id);
          setPedirExcecao(false);
          if (erro?.campo === "pessoa") setErro(null);
        }}
        aoTrocar={() => {
          setPessoa(null);
          setEscolhida(null);
          requestAnimationFrame(() => focar("agenda-busca"));
        }}
        aoMudarEscolhida={(id) => {
          setEscolhida(id);
          setPedirExcecao(false);
        }}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="agenda-servico">Serviço *</Label>
          <select
            id="agenda-servico"
            value={servicoId}
            aria-invalid={erroNo("servico") ? true : undefined}
            aria-describedby={erroNo("servico") ? "agenda-servico-erro" : undefined}
            onChange={(e) => {
              setServicoId(e.target.value);
              setPedirExcecao(false);
              if (erro?.campo === "servico") setErro(null);
            }}
            className={CLASSE_DO_SELETOR}
          >
            <option value="">Escolha o serviço</option>
            {servicos.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </select>
          {ajudaDoErro("servico", "agenda-servico-erro")}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="agenda-dia">Dia *</Label>
          <Input
            id="agenda-dia"
            type="date"
            value={dia}
            min={hoje}
            max={ultimoDia}
            required
            onChange={(e) => {
              if (e.target.value) setDia(e.target.value);
            }}
          />
          <p className="texto-pequeno text-texto-terciario">Até {diaCurto(ultimoDia)}.</p>
        </div>
      </div>

      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend id="agenda-horarios-rotulo" className="mb-2 texto-corpo-destaque text-texto-primario">
          Horários livres *
        </legend>
        {!servicoId ? (
          <p className="texto-pequeno text-texto-secundario">Escolha o serviço para ver os horários.</p>
        ) : horarios === null ? (
          <p role="status" className="texto-pequeno text-texto-secundario">
            Carregando os horários…
          </p>
        ) : horarios.length === 0 ? (
          <p role="status" className="texto-pequeno text-texto-secundario">
            Nenhum horário livre em {diaCurto(dia)}. Escolha outro dia.
          </p>
        ) : (
          <RadioGroupPrimitive.Root
            id="agenda-horarios"
            aria-labelledby="agenda-horarios-rotulo"
            aria-describedby={erroNo("horario") ? "agenda-horarios-erro" : undefined}
            aria-invalid={erroNo("horario") ? true : undefined}
            value={inicio ?? ""}
            onValueChange={(v) => {
              setInicio(v);
              if (erro?.campo === "horario") setErro(null);
            }}
            className="flex flex-wrap gap-2"
          >
            {horarios.map((h) => (
              <RadioGroupPrimitive.Item
                key={h.inicio}
                value={h.inicio}
                aria-label={`${horaFalada(h.inicio)}${h.vagas > 1 ? `, ${h.vagas} vagas` : ", 1 vaga"}`}
                className={cn(
                  "alvo-toque flex h-12 min-w-[88px] flex-col items-center justify-center rounded-[12px] border border-borda-forte bg-fundo-superficie px-4 texto-corpo-destaque text-texto-primario tabular-nums outline-none transition-colors hover:bg-fundo-superficie-alt focus-visible:ring-[3px] focus-visible:ring-ring",
                  "data-[state=checked]:border-destaque-marinho-fixo data-[state=checked]:bg-destaque-marinho-fixo data-[state=checked]:text-texto-invertido",
                )}
              >
                {horaDaGrade(h.inicio)}
                {h.vagas > 1 ? <span className="texto-pequeno font-normal opacity-80">{h.vagas} vagas</span> : null}
              </RadioGroupPrimitive.Item>
            ))}
          </RadioGroupPrimitive.Root>
        )}
        {ajudaDoErro("horario", "agenda-horarios-erro")}
      </fieldset>

      {uso?.ativoEm && servico ? (
        <Alerta tipo="aviso" titulo="Já tem horário marcado neste serviço">
          {nomeEscolhida} tem {servico.nome} em {diaCurto(bahiaEmCampos(new Date(uso.ativoEm)).data)} às {horaFalada(uso.ativoEm)}. Só dá para marcar outro depois desse.
        </Alerta>
      ) : null}

      {precisaMotivo ? (
        <div className="flex flex-col gap-3 rounded-[16px] bg-status-aviso-fundo p-4">
          <p className="texto-corpo-destaque text-status-aviso-texto">
            {uso && uso.limiteMensal !== null
              ? `Limite do mês atingido: ${nomeEscolhida} usou ${uso.usadosNoMes} de ${uso.limiteMensal} em ${servico?.nome ?? "este serviço"}.`
              : "O limite do mês foi atingido."}
          </p>
          <div className="flex flex-col gap-2">
            <Label htmlFor="agenda-motivo">Motivo da exceção *</Label>
            <Textarea
              id="agenda-motivo"
              rows={3}
              maxLength={MOTIVO_EXCECAO_MAXIMO}
              value={motivo}
              placeholder="Ex.: retorno pedido pelo médico"
              aria-invalid={erroNo("motivo") ? true : undefined}
              aria-describedby="agenda-motivo-ajuda"
              onChange={(e) => {
                setMotivo(e.target.value);
                if (erro?.campo === "motivo") setErro(null);
              }}
            />
            <p id="agenda-motivo-ajuda" className={cn("texto-pequeno", erroNo("motivo") ? "text-status-perigo-texto" : "text-texto-secundario")}>
              {erroNo("motivo") ?? "O motivo fica registrado na Atividade."}
            </p>
          </div>
        </div>
      ) : null}

      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend id="agenda-origem-rotulo" className="mb-2 texto-corpo-destaque text-texto-primario">
          Como a pessoa pediu *
        </legend>
        <RadioGroup aria-labelledby="agenda-origem-rotulo" value={origem} onValueChange={(v) => setOrigem(v as OrigemDaEquipe)} className="flex-row flex-wrap gap-6">
          {ORIGENS_DA_EQUIPE.map((o) => (
            <label key={o} className="flex min-h-11 cursor-pointer items-center gap-2.5 texto-corpo text-texto-primario">
              <RadioGroupItem value={o} />
              {NOME_DA_ORIGEM[o]}
            </label>
          ))}
        </RadioGroup>
      </fieldset>

      <p className="flex items-start gap-2 rounded-[12px] bg-destaque-azul-suave p-3 texto-pequeno text-destaque-azul">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        Não há aviso automático: combine o dia e o horário com a pessoa.
      </p>
    </PainelLateral>
  );
}

/** Busca e escolha da pessoa, com “Para quem?” (titular ou dependente) e o cadastro ali mesmo. */
function EscolhaDaPessoa({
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
  const [achados, setAchados] = React.useState<{ termo: string; pessoas: PessoaDaBusca[] } | null>(null);
  const [cadastrando, setCadastrando] = React.useState(false);

  // O resultado fica junto do termo buscado: enquanto o do termo atual não chega, é “Buscando…”.
  const limpo = termo.trim();
  const curto = limpo.length < 2;
  const resultados = curto ? null : achados?.termo === limpo ? achados.pessoas : null;
  const buscando = !curto && resultados === null;

  React.useEffect(() => {
    if (curto) return;
    let valido = true;
    const espera = setTimeout(() => {
      void acaoBuscarPessoas(limpo)
        .catch(() => SEM_CONEXAO)
        .then((r) => {
          if (valido) setAchados({ termo: limpo, pessoas: r.tipo === "ok" ? r.pessoas : [] });
        });
    }, ESPERA_DA_BUSCA_MS);
    return () => {
      valido = false;
      clearTimeout(espera);
    };
  }, [limpo, curto]);

  if (pessoa) {
    const opcoes = [{ id: pessoa.id, nome: pessoa.nome, detalhe: "Titular" }, ...pessoa.dependentes.map((d) => ({ id: d.id, nome: d.nome, detalhe: d.parentesco }))];
    return (
      <section aria-labelledby="agenda-pessoa-titulo" className="flex flex-col gap-3">
        <h3 id="agenda-pessoa-titulo" className="texto-corpo-destaque text-texto-primario">
          Quem vai ser atendido
        </h3>
        <div className="flex items-start gap-3 rounded-[14px] bg-status-sucesso-fundo p-4">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="min-w-0 break-words texto-corpo-destaque text-texto-primario">{pessoa.nome}</p>
            <p className="texto-pequeno text-texto-secundario">{[pessoa.empresa, celularEmTexto(pessoa.celular), pessoa.matricula ? `Matrícula ${pessoa.matricula}` : null].filter(Boolean).join(" · ")}</p>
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

  if (cadastrando) {
    return <CadastroRapido termo={termo} aoCancelar={() => setCadastrando(false)} aoSalvar={(p) => aoEscolher(p, p.id)} />;
  }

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
        {erro ??
          (buscando
            ? "Buscando…"
            : resultados === null
              ? "Digite pelo menos 2 letras ou os números do celular."
              : resultados.length === 0
                ? "Ninguém encontrado com essa busca."
                : resultados.length === 1
                  ? "1 pessoa encontrada."
                  : `${resultados.length} pessoas encontradas.`)}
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
                <span className="texto-pequeno text-texto-secundario">
                  {[p.empresa, celularEmTexto(p.celular), p.matricula ? `Matrícula ${p.matricula}` : null, p.dependentes.length ? `${p.dependentes.length} dependente${p.dependentes.length > 1 ? "s" : ""}` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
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
    const d = conferido.dados;
    toast.success(`Cadastro salvo: ${d.nome}.`);
    aoSalvar({ id: r.id, nome: d.nome, celular: d.celular, empresa: d.empresa, matricula: d.matricula, dependentes: [] });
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
      <Button type="button" variant="marinho" size="pequeno" disabled={gravando} onClick={() => void salvar()} className="w-fit">
        {gravando ? "Salvando…" : "Salvar e escolher"}
      </Button>
    </section>
  );
}
