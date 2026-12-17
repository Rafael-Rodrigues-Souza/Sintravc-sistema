"use client";

import { Info } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { ServicoDaAgenda } from "@/lib/agenda/leitura";
import { diaCurto, horaFalada, NOME_DA_ORIGEM, ORIGENS_DA_EQUIPE, type OrigemDaEquipe } from "@/lib/agenda/regras";
import { bahiaEmCampos } from "@/lib/datas";
import type { PessoaDaBusca } from "@/lib/pessoas-atendidas/pessoas";
import type { CampoDaPessoa } from "@/lib/pessoas-atendidas/regras";

import { acaoAgendar, acaoSuspensaoDaPessoa } from "./acoes";
import type { PedidoDeNovo } from "./area-agenda";
import { MensagemDoCampo } from "./mensagem-do-campo";
import { PainelLateral } from "./painel-lateral";
import { EscolhaDoHorario, useHorariosLivres } from "./passo-horario";
import { EscolhaDaPessoa, nomeDaEscolhida } from "./passo-pessoa";
import { AvisoDeAtivo, AvisoDeSuspensao, ExcecaoAoLimite } from "./passo-uso";

const CLASSE_DO_SELETOR =
  "h-[52px] w-full rounded-[14px] border border-borda-forte bg-fundo-superficie px-4 texto-corpo text-texto-primario outline-none focus-visible:border-destaque-azul focus-visible:ring-[4px] focus-visible:ring-destaque-azul/15 disabled:cursor-not-allowed disabled:opacity-60";

type Erro = { mensagem: string; campo?: "pessoa" | "servico" | "dia" | "horario" | "motivo" | "motivo-suspensao" | CampoDaPessoa };

/**
 * Novo agendamento pela equipe (E67, RF59, RF60; Figma 193:29683 e a exceção 243:36540). Os passos:
 * 1. a pessoa (passo-pessoa.tsx): busca por nome, celular ou matrícula, ou cadastro ali mesmo, e para quem;
 * 2. o serviço (só os que a pessoa marca e que estão disponíveis);
 * 3. o dia e um horário livre (passo-horario.tsx, que o remarcar da #83 reaproveita);
 * 4. o aviso de uso e o motivo da exceção, quando o limite do mês ou a suspensão por faltas pede (passo-uso.tsx);
 * 5. como a pessoa pediu (balcão ou telefone).
 * A tela avisa antes o que impede, com as mesmas contas do servidor; quem decide é `agendar()`.
 */
export function NovoAgendamento({
  pedido,
  servicos,
  hoje,
  ultimoDia,
  podeCadastrarPessoa,
  podeExcecaoSuspensao,
  aoFechar,
  aoMarcar,
}: {
  pedido: PedidoDeNovo;
  /** Só os serviços em que a pessoa marca e que estão disponíveis. */
  servicos: ServicoDaAgenda[];
  hoje: string;
  ultimoDia: string;
  podeCadastrarPessoa: boolean;
  /** ADM geral e ADM Atendimento marcam para quem está suspenso, com motivo (E68). */
  podeExcecaoSuspensao: boolean;
  aoFechar: () => void;
  /** Depois de marcar, com o dia do atendimento, para a agenda ir até ele. */
  aoMarcar: (dia: string) => void;
}) {
  const servicoInicial = servicos.some((s) => s.id === pedido.servicoId) ? pedido.servicoId! : servicos.length === 1 ? servicos[0]!.id : "";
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
  const [motivoSuspensao, setMotivoSuspensao] = React.useState("");
  const [erro, setErro] = React.useState<Erro | null>(null);
  const [gravando, setGravando] = React.useState(false);
  // Sobe quando um horário lota na hora de confirmar: pede a lista de novo.
  const [recarga, setRecarga] = React.useState(0);

  const servico = servicos.find((s) => s.id === servicoId);
  const { horarios, uso, erro: erroDosHorarios } = useHorariosLivres({ servicoId, dia, pessoaAtendidaId: escolhida, recarga });
  // Trocar a pessoa, o serviço ou o dia refaz a busca: até ela voltar, não dá para saber se o horário escolhido vale.
  const carregandoHorarios = servicoId !== "" && horarios === null;
  // O horário escolhido só vale se ainda está livre (lotou ou passou: a pessoa escolhe outro).
  const inicioLivre = inicio && horarios?.some((h) => h.inicio === inicio) ? inicio : null;

  // Com um horário ativo no serviço (RN25) não há exceção: o botão fica travado e o motivo não aparece.
  const precisaMotivo = !uso?.ativoEm && (!!uso?.limiteAtingido || pedirExcecao);
  // Suspensa por faltas (E68): vale para qualquer serviço, então o aviso vem logo ao escolher a pessoa (E29).
  // O ADM geral e o ADM Atendimento escrevem o motivo; o Atendimento fica travado.
  const [suspensao, setSuspensao] = React.useState<{ pessoaId: string; ate: string | null } | null>(null);
  React.useEffect(() => {
    if (!escolhida) return;
    let valendo = true;
    void acaoSuspensaoDaPessoa(escolhida)
      .catch(() => SEM_CONEXAO)
      .then((r) => valendo && r.tipo === "ok" && setSuspensao({ pessoaId: escolhida, ate: r.suspensaAte }));
    return () => {
      valendo = false;
    };
  }, [escolhida, recarga]);
  const suspensaAte = (suspensao?.pessoaId === escolhida ? suspensao.ate : null) ?? (escolhida ? (uso?.suspensaAte ?? null) : null);
  const suspensa = !!suspensaAte;
  const travado = !!uso?.ativoEm || (suspensa && !podeExcecaoSuspensao);
  const nomeEscolhida = nomeDaEscolhida(pessoa, escolhida);

  // Ao fechar, o foco volta para o botão “Novo agendamento” (o painel abre pelo endereço, sem gatilho do Radix).
  const voltarFoco = React.useRef<HTMLElement | null>(null);
  const fechar = () => {
    voltarFoco.current = document.getElementById("agenda-novo");
    setAberto(false);
    aoFechar();
  };

  function falhar(e: Erro, alvo: string) {
    setErro(e);
    requestAnimationFrame(() => document.getElementById(alvo)?.focus());
  }

  const limparErroDo = (campo: Erro["campo"]) => {
    if (erro?.campo === campo) setErro(null);
  };

  const confirmar = async () => {
    if (!escolhida) return falhar({ mensagem: "Busque e escolha a pessoa que vai ser atendida.", campo: "pessoa" }, "agenda-busca");
    if (!servicoId) return falhar({ mensagem: "Escolha o serviço.", campo: "servico" }, "agenda-servico");
    if (!inicioLivre) return falhar({ mensagem: "Escolha um horário livre.", campo: "horario" }, "agenda-horarios");
    if (suspensa && motivoSuspensao.trim() === "")
      return falhar({ mensagem: "Escreva o motivo para marcar durante a suspensão.", campo: "motivo-suspensao" }, "agenda-motivo-suspensao");
    if (precisaMotivo && motivo.trim() === "") return falhar({ mensagem: "Escreva o motivo da exceção ao limite.", campo: "motivo" }, "agenda-motivo");
    setGravando(true);
    setErro(null);
    const r = await acaoAgendar({
      servicoId,
      pessoaAtendidaId: escolhida,
      inicio: inicioLivre,
      origem,
      excecao: precisaMotivo ? { motivo } : undefined,
      excecaoSuspensao: suspensa ? { motivo: motivoSuspensao } : undefined,
    }).catch(() => SEM_CONEXAO);
    setGravando(false);
    if (r.tipo === "erro") {
      const codigo = "codigo" in r ? r.codigo : undefined;
      if (codigo === "suspensa") {
        // A pessoa foi suspensa enquanto o painel estava aberto: recarrega o uso, que traz o aviso.
        setRecarga((n) => n + 1);
        return podeExcecaoSuspensao ? falhar({ mensagem: r.mensagem, campo: "motivo-suspensao" }, "agenda-motivo-suspensao") : setErro({ mensagem: r.mensagem });
      }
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
    toast.success(`Marcado: ${nomeEscolhida}, ${servico?.nome}, ${diaCurto(dia)} às ${horaFalada(inicioLivre)}.`);
    setAberto(false);
    aoMarcar(dia);
  };

  const erroNo = (campo: Erro["campo"]) => (erro && erro.campo === campo ? erro.mensagem : undefined);
  const erroGeral = erro && !erro.campo ? erro.mensagem : erroDosHorarios;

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
          <Button type="button" variant="secundario" disabled={gravando} onClick={fechar} className="h-auto min-h-11 min-w-0 flex-1 whitespace-normal sm:flex-none">
            Cancelar
          </Button>
          <Button carregando={gravando} type="submit" disabled={gravando || travado || carregandoHorarios} className="h-auto min-h-11 min-w-0 flex-1 whitespace-normal sm:flex-none">
            {gravando ? "Marcando…" : precisaMotivo || suspensa ? "Confirmar com exceção" : "Confirmar agendamento"}
          </Button>
        </>
      }
    >
      {erroGeral ? (
        <Alerta tipo="erro" titulo="Não foi possível marcar">
          {erroGeral}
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
          limparErroDo("pessoa");
        }}
        aoTrocar={() => {
          setPessoa(null);
          setEscolhida(null);
          requestAnimationFrame(() => document.getElementById("agenda-busca")?.focus());
        }}
        aoMudarEscolhida={(id) => {
          setEscolhida(id);
          setPedirExcecao(false);
        }}
      />

      {suspensa ? (
        <AvisoDeSuspensao
          suspensaAte={suspensaAte}
          pessoa={nomeEscolhida}
          podeExcecao={podeExcecaoSuspensao}
          motivo={motivoSuspensao}
          erro={erroNo("motivo-suspensao")}
          aoMudar={(m) => {
            setMotivoSuspensao(m);
            limparErroDo("motivo-suspensao");
          }}
        />
      ) : null}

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
              limparErroDo("servico");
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
          <MensagemDoCampo id="agenda-servico-erro" mensagem={erroNo("servico")} />
        </div>
        <EscolhaDoHorario
          prefixo="agenda"
          servicoEscolhido={!!servicoId}
          dia={dia}
          hoje={hoje}
          ultimoDia={ultimoDia}
          horarios={horarios}
          inicio={inicioLivre}
          erro={erroNo("horario")}
          aoMudarDia={setDia}
          aoEscolher={(v) => {
            setInicio(v);
            limparErroDo("horario");
          }}
        />
      </div>

      <AvisoDeAtivo uso={uso} pessoa={nomeEscolhida} servico={servico?.nome} />

      {precisaMotivo ? (
        <ExcecaoAoLimite
          uso={uso}
          pessoa={nomeEscolhida}
          servico={servico?.nome}
          motivo={motivo}
          erro={erroNo("motivo")}
          aoMudar={(m) => {
            setMotivo(m);
            limparErroDo("motivo");
          }}
        />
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
