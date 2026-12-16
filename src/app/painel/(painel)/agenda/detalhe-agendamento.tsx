"use client";

import { CalendarClock, Check, UserX } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ContatoDaPessoa } from "@/lib/agenda/atendimento";
import type { DetalheDoAtendimento } from "@/lib/agenda/historico";
import { mensagemParaPessoa } from "@/lib/agenda/mensagem";
import { diaCurto, ehResultadoDaPresenca, horaDaGrade, horaFalada, NOME_DA_ORIGEM, NOME_DO_RESULTADO, outroResultado, type ResultadoDaPresenca } from "@/lib/agenda/regras";
import { horarioDoHistorico } from "@/lib/agenda/textos-do-historico";
import { bahiaEmCampos, dataNaBahia, quandoNaBahia } from "@/lib/datas";
import { duracaoEmTexto } from "@/lib/servicos/regras";

import { acaoCancelar, acaoCorrigirPresenca, acaoDetalhe, acaoRegistrarPresenca, acaoRemarcar } from "./acoes";
import { AvisarPessoa, BotoesDeContato } from "./avisar-pessoa";
import { CampoDeTexto } from "./campo-de-texto";
import { PainelLateral } from "./painel-lateral";
import { EscolhaDoHorario, useHorariosLivres } from "./passo-horario";
import { NOME_DO_ESTADO, SeloDoEstado } from "./selo-do-estado";

type Modo = "ver" | "cancelar" | "remarcar" | "corrigir" | { avisar: { titulo: string; contato: ContatoDaPessoa | null; mensagem: string | null } };
type Erro = { mensagem: string; campo?: "motivo" | "horario" };
type Carregado = { id: string; recarga: number; detalhe: DetalheDoAtendimento | null; erro: string | null };

const BOTAO = "h-auto min-h-11 min-w-0 flex-1 whitespace-normal sm:flex-none";

/**
 * O detalhe do atendimento (RF57, E68; Figma 190:25620), no painel lateral (folha de baixo no celular). O mesmo
 * painel troca de conteúdo para cancelar, remarcar e corrigir a presença (Figma 190:25889 e 244:36706) e, depois,
 * para “avisar a pessoa”, sem abrir uma janela por cima da outra. O servidor confere tudo de novo.
 */
export function DetalheAgendamento({
  id,
  hoje,
  ultimoDia,
  origem,
  aoFechar,
  aoMudou,
  aoAbrir,
}: {
  id: string;
  hoje: string;
  ultimoDia: string;
  /** Quem abriu: o foco volta para ele ao fechar. */
  origem?: React.RefObject<HTMLElement | null>;
  aoFechar: () => void;
  /** Algo mudou no atendimento: a agenda atrás se atualiza. */
  aoMudou: () => void;
  /** Abrir outro atendimento da mesma pessoa. */
  aoAbrir: (id: string) => void;
}) {
  const [aberto, setAberto] = React.useState(true);
  const [recarga, setRecarga] = React.useState(0);
  const [carregado, setCarregado] = React.useState<Carregado | null>(null);
  const [modo, setModo] = React.useState<Modo>("ver");
  const [motivo, setMotivo] = React.useState("");
  const [mensagemEditada, setMensagemEditada] = React.useState<string | null>(null);
  const [dia, setDia] = React.useState(hoje);
  const [inicio, setInicio] = React.useState<string | null>(null);
  const [erro, setErro] = React.useState<Erro | null>(null);
  const [gravando, setGravando] = React.useState(false);
  // Atendido e Faltou ficam lado a lado: só o clicado gira (#126).
  const [registrando, setRegistrando] = React.useState<ResultadoDaPresenca | null>(null);
  const [recargaHorarios, setRecargaHorarios] = React.useState(0);

  React.useEffect(() => {
    let valido = true;
    void acaoDetalhe(id)
      .catch(() => SEM_CONEXAO)
      .then((r) => {
        if (!valido) return;
        setCarregado(r.tipo === "erro" ? { id, recarga, detalhe: null, erro: r.mensagem } : { id, recarga, detalhe: r.detalhe, erro: null });
      });
    return () => {
      valido = false;
    };
  }, [id, recarga]);

  // Enquanto o pedido novo não chega, mostra o que já tinha do mesmo atendimento (sem piscar ao atualizar).
  const atual = carregado?.id === id ? carregado : null;
  const d = atual?.detalhe ?? null;

  const { horarios } = useHorariosLivres({ servicoId: modo === "remarcar" && d ? d.servico.id : "", dia, pessoaAtendidaId: null, recarga: recargaHorarios });
  const livres = horarios?.filter((h) => h.inicio !== d?.inicio) ?? null;
  const inicioLivre = inicio && livres?.some((h) => h.inicio === inicio) ? inicio : null;

  const mensagemPronta =
    d && (modo === "cancelar" || (modo === "remarcar" && inicioLivre))
      ? mensagemParaPessoa({ pessoa: d.pessoa.nome, servico: d.servico.nome, inicio: new Date(d.inicio), motivo, remarcadoPara: modo === "remarcar" ? new Date(inicioLivre!) : null })
      : "";
  const mensagem = mensagemEditada ?? mensagemPronta;

  const fechar = () => {
    setAberto(false);
    aoFechar();
  };

  const focar = (alvo: string) => requestAnimationFrame(() => document.getElementById(alvo)?.focus());

  const entrar = (novo: Modo) => {
    setModo(novo);
    setMotivo("");
    setMensagemEditada(null);
    setErro(null);
    setInicio(null);
    if (novo === "remarcar" && d) setDia(bahiaEmCampos(new Date(d.inicio)).data >= hoje ? bahiaEmCampos(new Date(d.inicio)).data : hoje);
    if (novo === "cancelar" || novo === "corrigir") focar("atendimento-motivo");
    if (novo === "remarcar") focar("remarcar-dia");
  };

  const depois = (sucesso: string) => {
    toast.success(sucesso);
    setRecarga((n) => n + 1);
    aoMudou();
  };

  const presenca = async (resultado: ResultadoDaPresenca) => {
    if (!d) return;
    setGravando(true);
    setRegistrando(resultado);
    setErro(null);
    const r = await acaoRegistrarPresenca({ id: d.id, resultado }).catch(() => SEM_CONEXAO);
    setGravando(false);
    setRegistrando(null);
    if (r.tipo === "erro") return setErro({ mensagem: r.mensagem });
    const suspensa = r.suspensaAte ? ` ${d.pessoa.nome} está suspensa por faltas até ${dataNaBahia(new Date(r.suspensaAte))}.` : "";
    depois(resultado === "concluido" ? `Presença registrada: ${d.pessoa.nome} foi atendida.` : `Falta registrada.${suspensa}`);
  };

  const enviar = async () => {
    if (!d || typeof modo !== "string" || modo === "ver") return;
    if (modo === "remarcar" && !inicioLivre) return falhar({ mensagem: "Escolha o novo horário.", campo: "horario" }, "remarcar-horarios");
    if (motivo.trim() === "") return falhar({ mensagem: "Escreva o motivo.", campo: "motivo" }, "atendimento-motivo");
    setGravando(true);
    setErro(null);
    const r =
      modo === "cancelar"
        ? await acaoCancelar({ id: d.id, motivo, mensagem }).catch(() => SEM_CONEXAO)
        : modo === "remarcar"
          ? await acaoRemarcar({ id: d.id, inicio: inicioLivre, motivo, mensagem }).catch(() => SEM_CONEXAO)
          : ehResultadoDaPresenca(d.estado)
            ? await acaoCorrigirPresenca({ id: d.id, resultado: outroResultado(d.estado), motivo }).catch(() => SEM_CONEXAO)
            : { tipo: "erro" as const, mensagem: "Só dá para corrigir uma presença já registrada." };
    setGravando(false);
    if (r.tipo === "erro") {
      const codigo = "codigo" in r ? r.codigo : undefined;
      if (codigo === "motivo") return falhar({ mensagem: r.mensagem, campo: "motivo" }, "atendimento-motivo");
      if (codigo === "lotado" || codigo === "horario_invalido" || codigo === "bloqueado") {
        setInicio(null);
        setRecargaHorarios((n) => n + 1);
        return falhar({ mensagem: r.mensagem, campo: "horario" }, "remarcar-horarios");
      }
      return setErro({ mensagem: r.mensagem });
    }
    setRecarga((n) => n + 1);
    aoMudou();
    if (modo === "corrigir") {
      toast.success("Presença corrigida.");
      setModo("ver");
      return;
    }
    const contato = "contato" in r ? r.contato : null;
    const titulo = modo === "cancelar" ? "Atendimento cancelado" : `Remarcado para ${horarioDoHistorico(inicioLivre!)}`;
    setModo({ avisar: { titulo, contato, mensagem: mensagem.trim() || null } });
  };

  function falhar(e: Erro, alvo: string) {
    setErro(e);
    focar(alvo);
  }

  const erroNo = (campo: Erro["campo"]) => (erro && erro.campo === campo ? erro.mensagem : undefined);
  const erroGeral = erro && !erro.campo ? erro.mensagem : null;

  const titulo =
    modo === "cancelar"
      ? "Cancelar atendimento?"
      : modo === "remarcar"
        ? "Remarcar atendimento"
        : modo === "corrigir"
          ? "Corrigir presença"
          : d
            ? `${d.servico.nome} · ${horaDaGrade(d.inicio)}`
            : "Atendimento";
  const descricao = d
    ? `${d.pessoa.nome} · ${diaCurto(bahiaEmCampos(new Date(d.inicio)).data)} às ${horaFalada(d.inicio)} · ${duracaoEmTexto(d.servico.duracaoMin)}${d.origem ? ` · ${NOME_DA_ORIGEM[d.origem]}` : ""}`
    : undefined;

  const voltar = (
    <Button type="button" variant="secundario" disabled={gravando} onClick={() => entrar("ver")} className={BOTAO}>
      Voltar
    </Button>
  );
  const botoes =
    typeof modo === "object" ? (
      <Button type="button" onClick={() => entrar("ver")} className={BOTAO}>
        Concluir
      </Button>
    ) : modo === "cancelar" ? (
      <>
        {voltar}
        <Button carregando={gravando} type="submit" variant="perigo" disabled={gravando || motivo.trim() === ""} className={BOTAO}>
          {gravando ? "Cancelando…" : "Cancelar atendimento"}
        </Button>
      </>
    ) : modo === "remarcar" ? (
      <>
        {voltar}
        <Button carregando={gravando} type="submit" disabled={gravando} className={BOTAO}>
          {gravando ? "Remarcando…" : "Remarcar"}
        </Button>
      </>
    ) : modo === "corrigir" ? (
      <>
        {voltar}
        <Button carregando={gravando} type="submit" disabled={gravando} className={BOTAO}>
          {gravando ? "Corrigindo…" : "Corrigir presença"}
        </Button>
      </>
    ) : d && (d.pode.cancelar || d.pode.remarcar) ? (
      <>
        {d.pode.cancelar ? (
          <Button type="button" variant="perigo" onClick={() => entrar("cancelar")} className={BOTAO}>
            Cancelar atendimento
          </Button>
        ) : null}
        {d.pode.remarcar ? (
          <Button type="button" variant="secundario" onClick={() => entrar("remarcar")} className={BOTAO}>
            <CalendarClock aria-hidden />
            Remarcar
          </Button>
        ) : null}
      </>
    ) : (
      <Button type="button" variant="secundario" onClick={fechar} className={BOTAO}>
        Fechar
      </Button>
    );

  return (
    <PainelLateral
      aberto={aberto}
      aoMudar={(v) => (v ? setAberto(true) : fechar())}
      origem={origem}
      titulo={titulo}
      descricao={descricao}
      aoEnviar={() => void enviar()}
      botoes={botoes}
    >
      {erroGeral ? (
        <Alerta tipo="erro" titulo="Não foi possível concluir">
          {erroGeral}
        </Alerta>
      ) : null}

      {!atual ? (
        <Carregando />
      ) : atual.erro ? (
        <Alerta tipo="erro" titulo="Não foi possível abrir o atendimento">
          {atual.erro}
        </Alerta>
      ) : !d ? (
        <Alerta tipo="aviso" titulo="Atendimento não encontrado">
          Este atendimento não existe mais. Feche e atualize a agenda.
        </Alerta>
      ) : typeof modo === "object" ? (
        <AvisarPessoa titulo={modo.avisar.titulo} contato={modo.avisar.contato} mensagem={modo.avisar.mensagem} nome={d.pessoa.nome} />
      ) : modo === "cancelar" || modo === "remarcar" ? (
        <>
          {modo === "remarcar" ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <p className="texto-pequeno text-texto-secundario sm:col-span-2">
                Antes: {horarioDoHistorico(d.inicio)}. Remarcar não conta como uso novo no limite do mês.
              </p>
              <EscolhaDoHorario
                prefixo="remarcar"
                servicoEscolhido
                dia={dia}
                hoje={hoje}
                ultimoDia={ultimoDia}
                horarios={livres}
                inicio={inicioLivre}
                erro={erroNo("horario")}
                aoMudarDia={(novo) => {
                  setDia(novo);
                  setInicio(null);
                }}
                aoEscolher={(v) => {
                  setInicio(v);
                  if (erro?.campo === "horario") setErro(null);
                }}
              />
            </div>
          ) : null}
          <CampoDeTexto
            id="atendimento-motivo"
            rotulo="Motivo *"
            valor={motivo}
            placeholder={modo === "cancelar" ? "Ex.: profissional doente" : "Ex.: a pessoa pediu outro dia"}
            ajuda="Fica registrado no histórico do atendimento."
            erro={erroNo("motivo")}
            aoMudar={(v) => {
              setMotivo(v);
              if (erro?.campo === "motivo") setErro(null);
            }}
          />
          <CampoDeTexto
            id="atendimento-mensagem"
            tipo="mensagem"
            rotulo="Mensagem para a pessoa"
            linhas={4}
            valor={mensagem}
            placeholder={modo === "remarcar" ? "Escolha o novo horário para a mensagem ficar pronta." : undefined}
            ajuda="Já vem pronta e dá para mudar. Depois de confirmar, você manda por WhatsApp ou lê ao telefone."
            aoMudar={setMensagemEditada}
          />
        </>
      ) : modo === "corrigir" && ehResultadoDaPresenca(d.estado) ? (
        <>
          <p className="texto-corpo text-texto-primario">
            Trocar de <strong>{NOME_DO_RESULTADO[d.estado]}</strong> para <strong>{NOME_DO_RESULTADO[outroResultado(d.estado)]}</strong>.
            {d.estado === "concluido" ? " A falta conta na regra de suspensão." : " Se a falta tinha suspendido a pessoa, a suspensão pode acabar."}
          </p>
          <CampoDeTexto
            id="atendimento-motivo"
            rotulo="Motivo da correção *"
            valor={motivo}
            placeholder="Ex.: registrei na pessoa errada"
            ajuda="Fica registrado no histórico do atendimento."
            erro={erroNo("motivo")}
            aoMudar={(v) => {
              setMotivo(v);
              if (erro?.campo === "motivo") setErro(null);
            }}
          />
        </>
      ) : (
        <Ver d={d} gravando={gravando} registrando={registrando} aoPresenca={(r) => void presenca(r)} aoCorrigir={() => entrar("corrigir")} aoAbrir={aoAbrir} />
      )}
    </PainelLateral>
  );
}

function Carregando() {
  return (
    <div role="status" aria-label="Carregando o atendimento" className="flex flex-col gap-4">
      <Skeleton className="h-28 w-full rounded-[16px]" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}

/** O conteúdo do detalhe: a pessoa e o contato, a presença, o histórico e os outros atendimentos. */
function Ver({
  d,
  gravando,
  registrando,
  aoPresenca,
  aoCorrigir,
  aoAbrir,
}: {
  d: DetalheDoAtendimento;
  gravando: boolean;
  registrando: ResultadoDaPresenca | null;
  aoPresenca: (resultado: ResultadoDaPresenca) => void;
  aoCorrigir: () => void;
  aoAbrir: (id: string) => void;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <SeloDoEstado estado={d.estado} />
        {d.excecaoLimite ? <span className="rounded-full bg-destaque-azul-suave px-2.5 py-0.5 texto-pequeno font-semibold text-destaque-azul">Exceção ao limite</span> : null}
      </div>

      <section aria-label="Pessoa atendida" className="flex flex-col gap-3 rounded-[16px] bg-fundo-superficie-alt p-4">
        <div className="flex flex-col gap-0.5">
          <p className="break-words texto-corpo-destaque text-texto-primario">{d.pessoa.nome}</p>
          {d.pessoa.titular ? (
            <p className="texto-pequeno text-texto-secundario">
              {d.pessoa.parentesco ? `${d.pessoa.parentesco}, ` : ""}dependente de {d.pessoa.titular}
            </p>
          ) : null}
        </div>
        <BotoesDeContato contato={d.contato} nome={d.pessoa.nome} />
      </section>

      {d.suspensaAte ? (
        <Alerta tipo="aviso" titulo={`Suspensa por faltas até ${dataNaBahia(new Date(d.suspensaAte))}`}>
          Só o Administrador geral ou o ADM Atendimento marca um atendimento novo para {d.pessoa.nome} até lá.
        </Alerta>
      ) : null}

      {d.cancelamento ? (
        <Alerta tipo="informacao" titulo={d.cancelamento.tipo === "bloqueio" ? "Cancelado pelo bloqueio de horário" : "Cancelado"}>
          Motivo: {d.cancelamento.motivo}
        </Alerta>
      ) : null}

      {d.pode.presenca ? (
        <section aria-labelledby="detalhe-presenca" className="flex flex-col gap-3">
          <h3 id="detalhe-presenca" className="texto-titulo-card-pequeno text-texto-primario">
            Registrar presença
          </h3>
          <div className="flex gap-3">
            <Button carregando={registrando === "concluido"} type="button" disabled={gravando} onClick={() => aoPresenca("concluido")} className="h-auto min-h-11 flex-1 whitespace-normal">
              <Check aria-hidden />
              Atendido
            </Button>
            <Button carregando={registrando === "faltou"} type="button" variant="secundario" disabled={gravando} onClick={() => aoPresenca("faltou")} className="h-auto min-h-11 flex-1 whitespace-normal">
              <UserX aria-hidden />
              Faltou
            </Button>
          </div>
        </section>
      ) : d.pode.presencaMaisTarde ? (
        <p className="texto-pequeno text-texto-secundario">A presença pode ser registrada a partir das {horaFalada(d.inicio)} do dia do atendimento.</p>
      ) : null}

      {d.pode.corrigir ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-borda-padrao p-3">
          <p className="texto-pequeno text-texto-secundario">
            Presença: <span className="font-semibold text-texto-primario">{ehResultadoDaPresenca(d.estado) ? NOME_DO_RESULTADO[d.estado] : NOME_DO_ESTADO[d.estado]}</span>
          </p>
          <Button type="button" variant="secundario" size="pequeno" onClick={aoCorrigir}>
            Corrigir presença
          </Button>
        </div>
      ) : null}

      <section aria-labelledby="detalhe-historico" className="flex flex-col gap-3">
        <h3 id="detalhe-historico" className="texto-titulo-card-pequeno text-texto-primario">
          Histórico
        </h3>
        {d.historico.length === 0 ? (
          <p className="texto-pequeno text-texto-secundario">Nenhum registro ainda.</p>
        ) : (
          <ol aria-label="Histórico do atendimento" className="flex flex-col">
            {d.historico.map((h) => (
              <li key={h.id} className="relative flex flex-col gap-0.5 border-l-2 border-borda-padrao py-2 pl-4">
                <span aria-hidden className="absolute top-3.5 -left-[5px] size-2 rounded-full bg-destaque-azul" />
                <p className="texto-corpo-destaque text-texto-primario">{h.titulo}</p>
                <p className="texto-pequeno text-texto-secundario">
                  {h.quem} · <time dateTime={h.quando}>{quandoNaBahia(new Date(h.quando))}</time>
                </p>
                {h.linha ? <p className="texto-pequeno text-texto-secundario">{h.linha}</p> : null}
                {h.motivo ? <p className="break-words texto-pequeno text-texto-primario">Motivo: {h.motivo}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="detalhe-outros" className="flex flex-col gap-2">
        <h3 id="detalhe-outros" className="texto-titulo-card-pequeno text-texto-primario">
          Outros atendimentos da pessoa
        </h3>
        {d.outros.length === 0 ? (
          <p className="texto-pequeno text-texto-secundario">Nenhum outro atendimento nos serviços que você vê.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-borda-padrao">
            {d.outros.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => aoAbrir(o.id)}
                  aria-label={`${o.servico}, ${horarioDoHistorico(o.inicio)}, ${NOME_DO_ESTADO[o.estado]}`}
                  className="alvo-toque flex w-full items-center justify-between gap-3 rounded-[10px] py-2.5 text-left outline-none hover:bg-fundo-superficie-alt focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="break-words texto-corpo-destaque text-texto-primario">{o.servico}</span>
                    <span className="texto-pequeno text-texto-secundario">{horarioDoHistorico(o.inicio)}</span>
                  </span>
                  <SeloDoEstado estado={o.estado} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
