"use client";

import * as React from "react";
import { toast } from "sonner";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AfetadoPeloBloqueio, PedidoBloqueio } from "@/lib/agenda/bloqueios";
import { diaCurto, horaFalada } from "@/lib/agenda/regras";
import { bahiaEmCampos } from "@/lib/datas";

import { acaoBloquear, acaoPreviaBloqueio } from "../acoes";
import { BotoesDeContato } from "../avisar-pessoa";
import { CampoDeTexto } from "../campo-de-texto";
import { MensagemDoCampo } from "../mensagem-do-campo";
import { PainelLateral } from "../painel-lateral";

type Campo = "servicos" | "de" | "ate" | "faixa" | "motivo";
type Erro = { mensagem: string; campo?: Campo };

const ALVO: Record<Campo, string> = {
  servicos: "bloqueio-servico-0",
  de: "bloqueio-de",
  ate: "bloqueio-ate",
  faixa: "bloqueio-inicio",
  motivo: "bloqueio-motivo",
};

const quando = (inicio: string) => `${diaCurto(bahiaEmCampos(new Date(inicio)).data)} às ${horaFalada(inicio)}`;

/** Um atendimento que o bloqueio cancela: pessoa, serviço e horário. */
function LinhaDoAfetado({ a, avisar }: { a: AfetadoPeloBloqueio; avisar: boolean }) {
  return (
    <li className="flex flex-col gap-2 rounded-[14px] border border-borda-padrao p-3">
      <p className="texto-corpo-destaque break-words text-texto-primario">{a.pessoa}</p>
      <p className="texto-pequeno text-texto-secundario">
        {a.servico} · {quando(a.inicio)}
      </p>
      {avisar ? <BotoesDeContato contato={a.contato} mensagem={a.mensagem} nome={a.pessoa} compacto /> : null}
    </li>
  );
}

/**
 * “Bloquear horário” (RN35, E68): serviços, período, dia inteiro ou faixa e motivo. Antes de gravar, a prévia
 * mostra quem será cancelado (a mesma conta do servidor); depois, o passo de avisar cada pessoa, com Ligar e
 * WhatsApp e a mensagem pronta. Os passos trocam o conteúdo do mesmo painel.
 */
export function BloquearHorario({
  servicos,
  hoje,
  origem,
  aoFechar,
}: {
  servicos: { id: string; nome: string }[];
  hoje: string;
  origem: React.RefObject<HTMLElement | null>;
  aoFechar: () => void;
}) {
  const [aberto, setAberto] = React.useState(true);
  const [passo, setPasso] = React.useState<"dados" | "previa" | "avisar">("dados");
  const [escolhidos, setEscolhidos] = React.useState<string[]>(servicos.length === 1 ? [servicos[0]!.id] : []);
  const [de, setDe] = React.useState(hoje);
  const [ate, setAte] = React.useState(hoje);
  const [diaInteiro, setDiaInteiro] = React.useState(true);
  const [faixaInicio, setFaixaInicio] = React.useState("");
  const [faixaFim, setFaixaFim] = React.useState("");
  const [motivo, setMotivo] = React.useState("");
  const [afetados, setAfetados] = React.useState<AfetadoPeloBloqueio[]>([]);
  const [erro, setErro] = React.useState<Erro | null>(null);
  const [gravando, setGravando] = React.useState(false);

  const fechar = () => {
    setAberto(false);
    aoFechar();
  };

  function falhar(e: Erro) {
    setErro(e);
    if (e.campo) {
      setPasso("dados");
      const alvo = ALVO[e.campo];
      requestAnimationFrame(() => document.getElementById(alvo)?.focus());
    }
  }

  const pedido = (): PedidoBloqueio => ({
    servicoIds: escolhidos,
    de,
    ate,
    diaInteiro,
    faixaInicio: diaInteiro ? undefined : faixaInicio,
    faixaFim: diaInteiro ? undefined : faixaFim,
    motivo,
  });

  const gravar = async () => {
    setGravando(true);
    const r = await acaoBloquear(pedido()).catch(() => SEM_CONEXAO);
    setGravando(false);
    if (r.tipo === "erro") return falhar({ mensagem: r.mensagem, campo: "codigo" in r && r.codigo === "motivo" ? "motivo" : undefined });
    if (r.cancelados.length === 0) {
      toast.success("Horário bloqueado.");
      return fechar();
    }
    toast.success(r.cancelados.length === 1 ? "Horário bloqueado e 1 atendimento cancelado." : `Horário bloqueado e ${r.cancelados.length} atendimentos cancelados.`);
    setAfetados(r.cancelados);
    setPasso("avisar");
  };

  const conferir = async () => {
    if (escolhidos.length === 0) return falhar({ mensagem: "Escolha pelo menos um serviço.", campo: "servicos" });
    if (!de) return falhar({ mensagem: "Escolha o dia de início.", campo: "de" });
    if (!ate || ate < de) return falhar({ mensagem: "O fim do período não pode vir antes do início.", campo: "ate" });
    if (!diaInteiro && (!faixaInicio || !faixaFim || faixaFim <= faixaInicio))
      return falhar({ mensagem: "Escolha o horário de início e de fim, com o fim depois do início.", campo: "faixa" });
    if (motivo.trim() === "") return falhar({ mensagem: "Escreva o motivo do bloqueio.", campo: "motivo" });
    setErro(null);
    setGravando(true);
    const r = await acaoPreviaBloqueio(pedido()).catch(() => SEM_CONEXAO);
    setGravando(false);
    if (r.tipo === "erro") return falhar({ mensagem: r.mensagem });
    if (r.afetados.length === 0) return gravar();
    setAfetados(r.afetados);
    setPasso("previa");
  };

  const erroNo = (campo: Campo) => (erro && erro.campo === campo ? erro.mensagem : undefined);
  const erroGeral = erro && !erro.campo ? erro.mensagem : undefined;
  const quantos = afetados.length === 1 ? "1 atendimento" : `${afetados.length} atendimentos`;

  const titulo = passo === "previa" ? `Cancelar ${quantos}?` : passo === "avisar" ? "Avise as pessoas" : "Bloquear horário";
  const botoes =
    passo === "avisar" ? (
      <Button type="submit" className="h-auto min-h-11 min-w-0 flex-1 whitespace-normal sm:flex-none">
        Concluir
      </Button>
    ) : passo === "previa" ? (
      <>
        <Button type="button" variant="secundario" disabled={gravando} onClick={() => setPasso("dados")} className="h-auto min-h-11 min-w-0 flex-1 whitespace-normal sm:flex-none">
          Voltar
        </Button>
        <Button carregando={gravando} type="submit" variant="perigo" disabled={gravando} className="h-auto min-h-11 min-w-0 flex-1 whitespace-normal sm:flex-none">
          {gravando ? "Bloqueando…" : `Bloquear e cancelar ${quantos}`}
        </Button>
      </>
    ) : (
      <>
        <Button type="button" variant="secundario" disabled={gravando} onClick={fechar} className="h-auto min-h-11 min-w-0 flex-1 whitespace-normal sm:flex-none">
          Cancelar
        </Button>
        <Button carregando={gravando} type="submit" disabled={gravando} className="h-auto min-h-11 min-w-0 flex-1 whitespace-normal sm:flex-none">
          {gravando ? "Conferindo…" : "Bloquear horário"}
        </Button>
      </>
    );

  return (
    <PainelLateral
      aberto={aberto}
      aoMudar={(v) => (v ? setAberto(true) : !gravando && fechar())}
      origem={origem}
      titulo={titulo}
      descricao={
        passo === "dados"
          ? "O horário bloqueado some da agenda e ninguém marca nele."
          : passo === "previa"
            ? "Estes atendimentos caem no horário bloqueado e serão cancelados com o motivo do bloqueio."
            : "O sistema não manda mensagem sozinho: ligue ou mande WhatsApp para cada pessoa."
      }
      aoEnviar={() => void (passo === "dados" ? conferir() : passo === "previa" ? gravar() : fechar())}
      botoes={botoes}
    >
      {erroGeral ? (
        <Alerta tipo="erro" titulo="Não foi possível bloquear">
          {erroGeral}
        </Alerta>
      ) : null}

      {passo === "dados" ? (
        <>
          <fieldset className="flex min-w-0 flex-col gap-2" aria-describedby={erroNo("servicos") ? "bloqueio-servicos-erro" : undefined}>
            <legend className="mb-2 texto-corpo-destaque text-texto-primario">Serviços *</legend>
            {servicos.map((s, i) => (
              <label key={s.id} className="flex min-h-11 cursor-pointer items-center gap-3 texto-corpo text-texto-primario">
                <Checkbox
                  id={`bloqueio-servico-${i}`}
                  checked={escolhidos.includes(s.id)}
                  aria-invalid={erroNo("servicos") ? true : undefined}
                  onCheckedChange={(v) => {
                    setEscolhidos((atual) => (v === true ? [...atual, s.id] : atual.filter((id) => id !== s.id)));
                    if (erro?.campo === "servicos") setErro(null);
                  }}
                />
                {s.nome}
              </label>
            ))}
            <MensagemDoCampo id="bloqueio-servicos-erro" mensagem={erroNo("servicos")} />
          </fieldset>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor="bloqueio-de">De *</Label>
              <Input
                id="bloqueio-de"
                type="date"
                min={hoje}
                value={de}
                aria-invalid={erroNo("de") ? true : undefined}
                aria-describedby={erroNo("de") ? "bloqueio-de-erro" : undefined}
                onChange={(e) => {
                  setDe(e.target.value);
                  if (ate < e.target.value) setAte(e.target.value);
                }}
              />
              <MensagemDoCampo id="bloqueio-de-erro" mensagem={erroNo("de")} />
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor="bloqueio-ate">Até *</Label>
              <Input
                id="bloqueio-ate"
                type="date"
                min={de || hoje}
                value={ate}
                aria-invalid={erroNo("ate") ? true : undefined}
                aria-describedby={erroNo("ate") ? "bloqueio-ate-erro" : undefined}
                onChange={(e) => setAte(e.target.value)}
              />
              <MensagemDoCampo id="bloqueio-ate-erro" mensagem={erroNo("ate")} />
            </div>
          </div>

          <label className="flex min-h-11 cursor-pointer items-center gap-3 texto-corpo text-texto-primario">
            <Checkbox id="bloqueio-dia-inteiro" checked={diaInteiro} onCheckedChange={(v) => setDiaInteiro(v === true)} />
            Dia inteiro
          </label>

          {diaInteiro ? null : (
            <div className="grid grid-cols-2 gap-4">
              <div className="flex min-w-0 flex-col gap-2">
                <Label htmlFor="bloqueio-inicio">Das *</Label>
                <Input
                  id="bloqueio-inicio"
                  type="time"
                  step={60}
                  value={faixaInicio}
                  aria-invalid={erroNo("faixa") ? true : undefined}
                  aria-describedby={erroNo("faixa") ? "bloqueio-faixa-erro" : undefined}
                  onChange={(e) => setFaixaInicio(e.target.value)}
                />
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                <Label htmlFor="bloqueio-fim">Até as *</Label>
                <Input
                  id="bloqueio-fim"
                  type="time"
                  step={60}
                  value={faixaFim}
                  aria-invalid={erroNo("faixa") ? true : undefined}
                  aria-describedby={erroNo("faixa") ? "bloqueio-faixa-erro" : undefined}
                  onChange={(e) => setFaixaFim(e.target.value)}
                />
              </div>
              <div className="col-span-2 -mt-2">
                <MensagemDoCampo id="bloqueio-faixa-erro" mensagem={erroNo("faixa")} />
              </div>
            </div>
          )}

          <CampoDeTexto
            id="bloqueio-motivo"
            rotulo="Motivo *"
            valor={motivo}
            aoMudar={(v) => {
              setMotivo(v);
              if (erro?.campo === "motivo") setErro(null);
            }}
            erro={erroNo("motivo")}
            ajuda="Aparece na agenda e na mensagem para quem tiver atendimento cancelado."
            placeholder="Ex.: folga do profissional"
          />
        </>
      ) : (
        <ul aria-label={passo === "previa" ? "Atendimentos que serão cancelados" : "Atendimentos cancelados"} className="flex flex-col gap-2">
          {afetados.map((a) => (
            <LinhaDoAfetado key={a.id} a={a} avisar={passo === "avisar"} />
          ))}
        </ul>
      )}
    </PainelLateral>
  );
}
