"use client";

import { Lock, MapPin, Minus, Plus, X } from "lucide-react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import * as React from "react";
import { toast } from "sonner";

import { IconeDoServico } from "@/components/icone-do-servico";
import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { useTelaGrande } from "@/components/painel/use-tela-grande";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Drawer, DrawerBody, DrawerContent, DrawerHeader } from "@/components/ui/drawer";
import { JANELA_LATERAL } from "@/components/ui/janela";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import {
  CAPACIDADE_MAX,
  conferirCampos,
  DESCRICAO_MAX,
  DIAS_NA_TELA,
  duracaoEmTexto,
  ICONES_DE_SERVICO,
  LIMITE_MAX,
  limiteEmTexto,
  LOCAL_MAX,
  NOME_DO_DIA,
  NOME_DO_ICONE,
  NOME_MAX,
  faixasEmTexto,
  type CampoDoServico,
  type CamposServico,
  type Faixa,
  type IconeDeServico,
} from "@/lib/servicos/regras";
import type { ResponsavelDoServico, ServicoDoPainel } from "@/lib/servicos/servicos";
import { cn } from "@/lib/utils";

import { Interruptor } from "@/components/painel/interruptor";
import { acaoSalvarServico } from "./acoes";

/** Durações que o seletor oferece. Um valor gravado fora da lista também aparece. */
const DURACOES = [10, 15, 20, 30, 40, 45, 60, 90, 120, 180, 240];

const CLASSE_DO_SELETOR =
  "h-[52px] w-full rounded-[14px] border border-borda-forte bg-fundo-superficie px-4 texto-corpo text-texto-primario outline-none focus-visible:border-destaque-azul focus-visible:ring-[4px] focus-visible:ring-destaque-azul/15 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destaque-vermelho";

const camposVazios = (): CamposServico => ({
  nome: "",
  descricao: "",
  icone: "",
  duracaoMin: 30,
  capacidade: 1,
  limiteMensal: null,
  local: "",
  abertoNoSite: false,
  indisponivel: false,
  responsaveisIds: [],
  horarios: [],
});

/** Os campos do formulário a partir do serviço gravado. */
export function camposDoServico(s: ServicoDoPainel): CamposServico {
  return {
    nome: s.nome,
    descricao: s.descricao ?? "",
    icone: s.icone,
    duracaoMin: s.duracaoMin,
    capacidade: s.capacidade,
    limiteMensal: s.limiteMensal,
    local: s.local ?? "",
    abertoNoSite: s.abertoNoSite,
    indisponivel: s.indisponivel,
    responsaveisIds: s.responsaveis.map((r) => r.id),
    horarios: s.horarios,
  };
}

/**
 * Novo serviço e edição (RF61, RF62, RN19, E66; Figma 193:29116 e 191:26080). No computador, o
 * painel lateral do Figma; abaixo de lg, a folha inferior com as ações embaixo (E50). Para o ATD,
 * só duração, horários e local ficam abertos; o resto aparece em “Definido pelo Administrador geral”.
 */
export function FormularioServico({
  aberto,
  aoMudar,
  servico,
  responsaveis,
  pessoaId,
  origem,
  aoSalvar,
}: {
  aberto: boolean;
  aoMudar: (aberto: boolean) => void;
  /** null = novo serviço (só o ADM). */
  servico: ServicoDoPainel | null;
  responsaveis: ResponsavelDoServico[];
  pessoaId: string;
  /** O botão que abriu: ao fechar, o foco volta para ele (se ainda estiver na tela). */
  origem?: React.RefObject<HTMLElement | null>;
  aoSalvar: () => void;
}) {
  const grande = useTelaGrande();
  const devolverFoco = (e: Event) => {
    if (origem?.current?.isConnected) {
      e.preventDefault();
      origem.current.focus();
    }
  };
  const titulo = servico ? "Editar serviço" : "Novo serviço";
  const descricao = servico
    ? "As mudanças aparecem na hora na página Benefícios."
    : "O serviço só aparece no site quando “Aparece no site” estiver ligado.";
  const corpo = (
    <Corpo
      // Fixa: o corpo sai da tela inteiro ao fechar e volta em branco; trocar a chave apagava o que foi
      // digitado enquanto o painel ainda saía.
      key={servico?.id ?? "novo"}
      servico={servico}
      responsaveis={responsaveis}
      pessoaId={pessoaId}
      grande={grande}
      aoSalvar={aoSalvar}
      aoCancelar={() => aoMudar(false)}
    />
  );

  if (grande) {
    return (
      <Dialog open={aberto} onOpenChange={aoMudar}>
        {/* O painel lateral do Figma: preso à direita, com a altura da tela. */}
        <DialogContent
          onCloseAutoFocus={devolverFoco}
          className={cn(
            "top-0 right-0 left-auto h-dvh max-h-dvh w-full max-w-[560px] translate-x-0 translate-y-0 rounded-none border-y-0 border-r-0",
            "data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100",
            JANELA_LATERAL,
          )}
        >
          <DialogHeader titulo={titulo} descricao={descricao} />
          {corpo}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open={aberto} onOpenChange={aoMudar} repositionInputs={false}>
      <DrawerContent>
        <DrawerHeader titulo={titulo} descricao={descricao} />
        {corpo}
      </DrawerContent>
    </Drawer>
  );
}

function Corpo({
  servico,
  responsaveis,
  pessoaId,
  grande,
  aoSalvar,
  aoCancelar,
}: {
  servico: ServicoDoPainel | null;
  responsaveis: ResponsavelDoServico[];
  pessoaId: string;
  grande: boolean;
  aoSalvar: () => void;
  aoCancelar: () => void;
}) {
  // Novo serviço: só o ADM chega aqui (o botão só aparece para ele, e o servidor confere).
  const pode = servico?.pode ?? { funcionamento: true, cadastro: true, site: true };
  const [campos, setCampos] = React.useState<CamposServico>(servico ? camposDoServico(servico) : camposVazios());
  const mudar = (mudanca: Partial<CamposServico>) => setCampos((atuais) => ({ ...atuais, ...mudanca }));
  const [erro, setErro] = React.useState<{ mensagem: string; campo?: CampoDoServico } | null>(null);
  const [gravando, setGravando] = React.useState(false);

  const erroNo = (campo: CampoDoServico) => (erro?.campo === campo ? erro.mensagem : undefined);
  const focar = (campo: CampoDoServico) => {
    const alvo = campo.startsWith("horario-") ? `servico-${campo}-ligar` : `servico-${campo}`;
    document.getElementById(alvo)?.focus();
  };

  const salvar = async () => {
    const conferido = conferirCampos(campos);
    if (!conferido.ok) {
      setErro({ mensagem: conferido.mensagem, campo: conferido.campo });
      if (conferido.campo) focar(conferido.campo);
      return;
    }
    setGravando(true);
    setErro(null);
    const r = await acaoSalvarServico({ id: servico?.id, campos }).catch(() => SEM_CONEXAO);
    setGravando(false);
    if (r.tipo === "erro") {
      const campo = "campo" in r ? (r.campo as CampoDoServico | undefined) : undefined;
      setErro({ mensagem: r.mensagem, campo });
      if (campo) focar(campo);
      return;
    }
    toast.success(servico ? "Serviço salvo" : campos.abertoNoSite ? "Serviço criado: já está na página Benefícios" : "Serviço criado. Só a equipe vê.");
    aoSalvar();
  };

  const ajuda = (campo: CampoDoServico, texto: string) => (
    <p id={`servico-${campo}-ajuda`} className={cn("texto-pequeno", erroNo(campo) ? "text-status-perigo-texto" : "text-texto-secundario")}>
      {erroNo(campo) ?? texto}
    </p>
  );
  const contador = (valor: string, maximo: number) => (
    <span aria-hidden className={cn("texto-pequeno", valor.length >= maximo ? "text-status-perigo-texto" : "text-texto-terciario")}>
      {valor.length}/{maximo}
    </span>
  );

  const nomesDosResponsaveis = (servico?.responsaveis ?? [])
    .map((r) => (r.id === pessoaId ? `${r.nome} (você)` : r.nome))
    .join(", ");

  const camposDoFormulario = (
    <>
      {erro && !erro.campo ? (
        <Alerta tipo="erro" titulo="Não foi possível salvar">
          {erro.mensagem}
        </Alerta>
      ) : null}

      {pode.cadastro ? (
        <>
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <Label htmlFor="servico-nome">Nome *</Label>
              {contador(campos.nome, NOME_MAX)}
            </div>
            <Input
              id="servico-nome"
              value={campos.nome}
              maxLength={NOME_MAX}
              autoComplete="off"
              placeholder="Ex.: Assessoria jurídica"
              aria-invalid={erroNo("nome") ? true : undefined}
              aria-describedby={erroNo("nome") ? "servico-nome-ajuda" : undefined}
              onChange={(e) => mudar({ nome: e.target.value })}
            />
            {erroNo("nome") ? ajuda("nome", "") : null}
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <Label htmlFor="servico-descricao">Descrição para o associado</Label>
              {contador(campos.descricao, DESCRICAO_MAX)}
            </div>
            <Textarea
              id="servico-descricao"
              rows={3}
              maxLength={DESCRICAO_MAX}
              className="min-h-[88px]"
              placeholder="O que é, para quem é e o que levar"
              value={campos.descricao}
              aria-invalid={erroNo("descricao") ? true : undefined}
              aria-describedby="servico-descricao-ajuda"
              onChange={(e) => mudar({ descricao: e.target.value })}
            />
            {ajuda("descricao", "Aparece no cartão do serviço, na página Benefícios.")}
          </div>

          <SeletorDeIcone valor={campos.icone} aoMudar={(icone) => mudar({ icone })} nome={campos.nome} erro={erroNo("icone")} />

          <fieldset className="flex min-w-0 flex-col gap-2" aria-describedby="servico-responsaveisIds-ajuda">
            <legend id="servico-responsaveisIds" tabIndex={-1} className="mb-1 texto-corpo-destaque text-texto-primario outline-none">
              Responsáveis
            </legend>
            {ajuda(
              "responsaveisIds",
              responsaveis.length === 0
                ? "Ninguém com o perfil Atendimento ainda. Convide em Equipe e perfis. Sem responsável, só o Administrador geral altera."
                : "Quem estiver marcado altera duração, horários e local deste serviço. O Administrador geral altera todos.",
            )}
            {responsaveis.length > 0 ? (
              <ul className="flex flex-col overflow-hidden rounded-[14px] border border-borda-padrao">
                {responsaveis.map((r) => {
                  const marcado = campos.responsaveisIds.includes(r.id);
                  return (
                    <li key={r.id} className={cn("border-b border-borda-padrao last:border-b-0", marcado && "bg-destaque-azul-suave")}>
                      <label className="flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2 texto-corpo text-texto-primario">
                        <Checkbox
                          checked={marcado}
                          onCheckedChange={(v) =>
                            mudar({
                              responsaveisIds: v === true ? [...campos.responsaveisIds, r.id] : campos.responsaveisIds.filter((id) => id !== r.id),
                            })
                          }
                        />
                        <span className="min-w-0 break-words">{r.nome}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </fieldset>
        </>
      ) : (
        <section aria-labelledby="servico-travado" className="flex flex-col gap-3 rounded-[16px] bg-fundo-superficie-alt p-4">
          <h3 id="servico-travado" className="flex items-center gap-2 texto-corpo-destaque text-texto-primario">
            <Lock aria-hidden className="size-4" />
            Definido pelo Administrador geral
          </h3>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-2 texto-pequeno sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
            <dt className="text-texto-secundario">Nome</dt>
            <dd className="break-words text-texto-primario">{servico?.nome}</dd>
            <dt className="text-texto-secundario">Descrição</dt>
            <dd className="break-words text-texto-primario">{servico?.descricao || "Sem descrição"}</dd>
            <dt className="text-texto-secundario">Ícone</dt>
            <dd className="flex items-center gap-2 text-texto-primario">
              {servico ? <IconeDoServico nome={servico.icone} className="size-4 text-destaque-azul" /> : null}
              {servico ? NOME_DO_ICONE[servico.icone] : null}
            </dd>
            <dt className="text-texto-secundario">Responsáveis</dt>
            <dd className="break-words text-texto-primario">{nomesDosResponsaveis || "Sem responsável"}</dd>
            <dt className="text-texto-secundario">Atendimentos ao mesmo tempo</dt>
            <dd className="text-texto-primario">{servico?.capacidade}</dd>
            <dt className="text-texto-secundario">Limite por associado</dt>
            <dd className="text-texto-primario">{servico ? limiteEmTexto(servico.limiteMensal) : null}</dd>
            <dt className="text-texto-secundario">No site</dt>
            <dd className="text-texto-primario">
              {servico?.abertoNoSite ? "Aparece em Benefícios" : "Fora do site"}
              {servico?.indisponivel ? " · Indisponível" : ""}
            </dd>
          </dl>
          <p className="texto-pequeno text-texto-secundario">Para mudar algum destes itens, fale com o Administrador geral.</p>
        </section>
      )}

      <div className={cn("grid gap-[18px] sm:gap-3", pode.cadastro && "sm:grid-cols-2")}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="servico-duracaoMin">Duração *</Label>
          <select
            id="servico-duracaoMin"
            value={campos.duracaoMin ?? ""}
            aria-invalid={erroNo("duracaoMin") ? true : undefined}
            aria-describedby="servico-duracaoMin-ajuda"
            onChange={(e) => mudar({ duracaoMin: e.target.value ? Number(e.target.value) : null })}
            className={CLASSE_DO_SELETOR}
          >
            {[...new Set([...DURACOES, ...(campos.duracaoMin ? [campos.duracaoMin] : [])])]
              .sort((a, b) => a - b)
              .map((min) => (
                <option key={min} value={min}>
                  {duracaoEmTexto(min)}
                </option>
              ))}
          </select>
          {ajuda("duracaoMin", "Quanto tempo dura cada atendimento.")}
        </div>
        {pode.cadastro ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="servico-capacidade">Atendimentos ao mesmo tempo *</Label>
            <Input
              id="servico-capacidade"
              inputMode="numeric"
              value={campos.capacidade ?? ""}
              aria-invalid={erroNo("capacidade") ? true : undefined}
              aria-describedby="servico-capacidade-ajuda"
              onChange={(e) => {
                const digitos = e.target.value.replace(/\D/g, "").slice(0, 2);
                mudar({ capacidade: digitos ? Number(digitos) : null });
              }}
            />
            {ajuda("capacidade", `De 1 a ${CAPACIDADE_MAX}. Ex.: 2 cadeiras no salão.`)}
          </div>
        ) : null}
      </div>

      {pode.cadastro ? <LimitePorMes valor={campos.limiteMensal} aoMudar={(limiteMensal) => mudar({ limiteMensal })} erro={erroNo("limiteMensal")} /> : null}

      <EditorDeHorarios horarios={campos.horarios} aoMudar={(horarios) => mudar({ horarios })} erroNo={erroNo} />

      <div className="flex flex-col gap-2">
        <Label htmlFor="servico-local">Local</Label>
        <div className="relative">
          <MapPin aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-texto-terciario" />
          <Input
            id="servico-local"
            className="pl-10"
            maxLength={LOCAL_MAX}
            placeholder="Ex.: Sede do sindicato, sala 2"
            value={campos.local}
            aria-invalid={erroNo("local") ? true : undefined}
            aria-describedby="servico-local-ajuda"
            onChange={(e) => mudar({ local: e.target.value })}
          />
        </div>
        {ajuda("local", "Aparece no cartão do serviço, com os horários.")}
      </div>

      {pode.site ? (
        <LinhaComInterruptor
          id="servico-abertoNoSite"
          rotulo="Aparece no site"
          descricao={campos.abertoNoSite ? "Ligado: o serviço aparece na página Benefícios." : "Desligado: fica salvo e só a equipe vê."}
          ligado={campos.abertoNoSite}
          aoMudar={(abertoNoSite) => mudar({ abertoNoSite })}
        />
      ) : null}
      {pode.cadastro ? (
        <LinhaComInterruptor
          id="servico-indisponivel"
          rotulo="Mostrar como indisponível"
          descricao="O cartão aparece no site com o selo “Indisponível”, como a Marcação de exames."
          ligado={campos.indisponivel}
          aoMudar={(indisponivel) => mudar({ indisponivel })}
        />
      ) : null}
    </>
  );

  const botoes = (
    <>
      <Button type="button" variant="secundario" disabled={gravando} onClick={aoCancelar} className="flex-1 sm:flex-none">
        Cancelar
      </Button>
      <Button carregando={gravando} type="submit" disabled={gravando} className="flex-1 sm:flex-none">
        {gravando ? "Salvando…" : servico ? "Salvar serviço" : "Criar serviço"}
      </Button>
    </>
  );

  const aoEnviar = (e: React.FormEvent) => {
    e.preventDefault();
    void salvar();
  };

  if (grande) {
    return (
      <form onSubmit={aoEnviar} noValidate className="flex min-h-0 flex-1 flex-col">
        <DialogBody className="flex-1">{camposDoFormulario}</DialogBody>
        <DialogFooter>{botoes}</DialogFooter>
      </form>
    );
  }
  return (
    <form onSubmit={aoEnviar} noValidate className="flex min-h-0 flex-col">
      <DrawerBody className="gap-[18px] px-5 pt-2">{camposDoFormulario}</DrawerBody>
      <div className="flex gap-3 border-t border-borda-padrao px-5 py-3">{botoes}</div>
    </form>
  );
}

/** Rótulo, descrição e o interruptor ao lado (Figma: “Abrir no site agora”). */
function LinhaComInterruptor({
  id,
  rotulo,
  descricao,
  ligado,
  aoMudar,
}: {
  id: string;
  rotulo: string;
  descricao: string;
  ligado: boolean;
  aoMudar: (ligado: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p id={`${id}-rotulo`} className="texto-corpo-destaque text-texto-primario">
          {rotulo}
        </p>
        <p id={`${id}-ajuda`} className="texto-pequeno text-texto-secundario">
          {descricao}
        </p>
      </div>
      <Interruptor id={id} ligado={ligado} rotuloId={`${id}-rotulo`} descricaoId={`${id}-ajuda`} aoMudar={aoMudar} />
    </div>
  );
}

/**
 * Ícone de identificação (Figma 193:29116): um grupo de opções (setas mudam, como em todo radiogroup),
 * com a prévia do cartão ao lado do nome.
 */
function SeletorDeIcone({ valor, aoMudar, nome, erro }: { valor: string; aoMudar: (icone: IconeDeServico) => void; nome: string; erro?: string }) {
  const escolhido = (ICONES_DE_SERVICO as readonly string[]).includes(valor) ? (valor as IconeDeServico) : null;
  return (
    <div className="flex flex-col gap-2">
      <p id="servico-icone-rotulo" className="texto-corpo-destaque text-texto-primario">
        Ícone *
      </p>
      <RadioGroupPrimitive.Root
        id="servico-icone"
        aria-labelledby="servico-icone-rotulo"
        aria-describedby="servico-icone-ajuda"
        aria-invalid={erro ? true : undefined}
        value={escolhido ?? ""}
        onValueChange={(v) => aoMudar(v as IconeDeServico)}
        className="flex flex-wrap gap-2"
      >
        {ICONES_DE_SERVICO.map((icone) => (
          <RadioGroupPrimitive.Item
            key={icone}
            value={icone}
            aria-label={NOME_DO_ICONE[icone]}
            className={cn(
              "flex size-12 items-center justify-center rounded-[12px] border outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring",
              "data-[state=checked]:border-2 data-[state=checked]:border-destaque-azul data-[state=checked]:bg-destaque-azul-suave data-[state=checked]:text-destaque-azul",
              "border-borda-forte bg-fundo-superficie text-texto-primario hover:bg-fundo-superficie-alt",
            )}
          >
            <IconeDoServico nome={icone} className="size-5" />
          </RadioGroupPrimitive.Item>
        ))}
      </RadioGroupPrimitive.Root>
      <p id="servico-icone-ajuda" className={cn("texto-pequeno", erro ? "text-status-perigo-texto" : "text-texto-secundario")}>
        {erro ?? "Aparece no cartão do serviço, no site e aqui no painel."}
      </p>
      {escolhido ? (
        <div className="flex items-center gap-3 rounded-[14px] bg-fundo-superficie-alt p-3" aria-hidden>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-destaque-azul-suave text-destaque-azul">
            <IconeDoServico nome={escolhido} className="size-5" />
          </span>
          <span className="min-w-0 break-words texto-pequeno text-texto-primario">
            Prévia: <strong className="font-semibold">{nome.trim() || "Nome do serviço"}</strong>
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** Limite por associado (RN26): “Sem limite” ou “Limitar por mês”, com − e +. */
function LimitePorMes({ valor, aoMudar, erro }: { valor: number | null; aoMudar: (limite: number | null) => void; erro?: string }) {
  const limitado = valor !== null;
  const passo = (delta: number) => aoMudar(Math.min(LIMITE_MAX, Math.max(1, (valor ?? 1) + delta)));
  return (
    <fieldset className="flex min-w-0 flex-col gap-2" aria-describedby="servico-limiteMensal-ajuda">
      <legend className="mb-1 texto-corpo-destaque text-texto-primario">Limite por associado *</legend>
      <p id="servico-limiteMensal-ajuda" className={cn("texto-pequeno", erro ? "text-status-perigo-texto" : "text-texto-secundario")}>
        {erro ?? "Quantas vezes cada associado pode usar o serviço no mês."}
      </p>
      <RadioGroup
        value={limitado ? "limitar" : "sem"}
        onValueChange={(v) => aoMudar(v === "limitar" ? (valor ?? 1) : null)}
        className="grid gap-2.5 sm:grid-cols-2"
      >
        <label
          className={cn(
            "flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[14px] border px-4 py-3 texto-corpo text-texto-primario",
            !limitado ? "border-destaque-azul bg-destaque-azul-suave" : "border-borda-forte bg-fundo-superficie",
          )}
        >
          <RadioGroupItem value="sem" />
          Sem limite
        </label>
        <label
          className={cn(
            "flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[14px] border px-4 py-3 texto-corpo text-texto-primario",
            limitado ? "border-destaque-azul bg-destaque-azul-suave" : "border-borda-forte bg-fundo-superficie",
          )}
        >
          <RadioGroupItem value="limitar" />
          Limitar por mês
        </label>
      </RadioGroup>
      {limitado ? (
        <div className="flex items-center gap-2">
          <Button type="button" variant="secundario" size="icone" aria-label="Diminuir o limite" disabled={valor <= 1} onClick={() => passo(-1)}>
            <Minus aria-hidden />
          </Button>
          <Input
            id="servico-limiteMensal"
            inputMode="numeric"
            aria-label="Vezes por mês"
            className="w-20 text-center"
            value={valor}
            aria-invalid={erro ? true : undefined}
            onChange={(e) => {
              const digitos = e.target.value.replace(/\D/g, "").slice(0, 2);
              aoMudar(digitos ? Number(digitos) : 0);
            }}
          />
          <Button type="button" variant="secundario" size="icone" aria-label="Aumentar o limite" disabled={valor >= LIMITE_MAX} onClick={() => passo(1)}>
            <Plus aria-hidden />
          </Button>
          <span className="texto-pequeno text-texto-secundario">por mês</span>
        </div>
      ) : null}
    </fieldset>
  );
}

/**
 * Dias e horários (Figma 191:26080): um interruptor por dia; ligado, as faixas do dia (início e fim),
 * com “Adicionar faixa”. Cada dia é um grupo com o nome do dia, e cada hora tem o rótulo completo
 * (“Segunda, faixa 1, início”) para o leitor de tela.
 */
function EditorDeHorarios({
  horarios,
  aoMudar,
  erroNo,
}: {
  horarios: Faixa[];
  aoMudar: (horarios: Faixa[]) => void;
  erroNo: (campo: CampoDoServico) => string | undefined;
}) {
  const doDia = (dia: number) => horarios.filter((f) => f.diaSemana === dia);
  const trocarDia = (dia: number, faixas: Faixa[]) => aoMudar([...horarios.filter((f) => f.diaSemana !== dia), ...faixas]);

  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend id="servico-horarios" tabIndex={-1} className="mb-1 texto-corpo-destaque text-texto-primario outline-none">
        Dias e horários
      </legend>
      {erroNo("horarios") ? <p className="texto-pequeno text-status-perigo-texto">{erroNo("horarios")}</p> : null}
      {DIAS_NA_TELA.map((dia) => {
        const faixas = doDia(dia);
        const ligado = faixas.length > 0;
        const nome = NOME_DO_DIA[dia];
        const erro = erroNo(`horario-${dia}`);
        const idRotulo = `servico-horario-${dia}-rotulo`;
        const idResumo = `servico-horario-${dia}-resumo`;
        return (
          <div
            key={dia}
            role="group"
            aria-labelledby={idRotulo}
            data-testid={`dia-${dia}`}
            className={cn("flex flex-col gap-3 rounded-[14px] border px-4 py-3", erro ? "border-destaque-vermelho" : "border-borda-padrao")}
          >
            <div className="flex items-center justify-between gap-3">
              <p id={idRotulo} className="texto-corpo-destaque text-texto-primario">
                {nome}
              </p>
              <div className="flex min-w-0 items-center gap-3">
                <span id={idResumo} className="truncate texto-pequeno text-texto-secundario">
                  {ligado ? faixasEmTexto(faixas) : "Fechado"}
                </span>
                <Interruptor
                  id={`servico-horario-${dia}-ligar`}
                  ligado={ligado}
                  rotuloId={idRotulo}
                  descricaoId={idResumo}
                  aoMudar={(v) => trocarDia(dia, v ? [{ diaSemana: dia, inicio: "08:00", fim: "12:00" }] : [])}
                />
              </div>
            </div>
            {ligado ? (
              <ul className="flex flex-col gap-2">
                {faixas.map((faixa, i) => {
                  const rotulo = `${nome}, faixa ${i + 1}`;
                  const mudarFaixa = (mudanca: Partial<Faixa>) => trocarDia(dia, faixas.map((f, j) => (j === i ? { ...f, ...mudanca } : f)));
                  return (
                    <li key={i} className="flex items-center gap-2">
                      <Input
                        type="time"
                        aria-label={`${rotulo}, início`}
                        className="h-12 min-w-0 flex-1 px-3"
                        value={faixa.inicio}
                        aria-invalid={erro ? true : undefined}
                        aria-describedby={erro ? `servico-horario-${dia}-erro` : undefined}
                        onChange={(e) => mudarFaixa({ inicio: e.target.value })}
                      />
                      <span aria-hidden className="texto-pequeno text-texto-secundario">
                        às
                      </span>
                      <Input
                        type="time"
                        aria-label={`${rotulo}, fim`}
                        className="h-12 min-w-0 flex-1 px-3"
                        value={faixa.fim}
                        aria-invalid={erro ? true : undefined}
                        aria-describedby={erro ? `servico-horario-${dia}-erro` : undefined}
                        onChange={(e) => mudarFaixa({ fim: e.target.value })}
                      />
                      <Button
                        type="button"
                        variant="secundario"
                        size="icone"
                        aria-label={`Tirar a faixa ${i + 1} de ${nome.toLowerCase()}`}
                        onClick={() => trocarDia(dia, faixas.filter((_, j) => j !== i))}
                      >
                        <X aria-hidden />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {erro ? (
              <p id={`servico-horario-${dia}-erro`} role="alert" className="texto-pequeno text-status-perigo-texto">
                {erro}
              </p>
            ) : null}
            {ligado ? (
              <Button
                type="button"
                variant="secundario"
                size="pequeno"
                className="self-start"
                onClick={() => {
                  const ultima = faixas.at(-1);
                  trocarDia(dia, [...faixas, { diaSemana: dia, inicio: ultima?.fim ?? "13:00", fim: "17:00" }]);
                }}
              >
                <Plus aria-hidden />
                Adicionar faixa<span className="sr-only"> em {nome.toLowerCase()}</span>
              </Button>
            ) : null}
          </div>
        );
      })}
    </fieldset>
  );
}
