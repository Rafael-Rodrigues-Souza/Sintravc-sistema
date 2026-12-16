"use client";

import * as React from "react";
import { MoreHorizontal } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { toast } from "sonner";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Alerta } from "@/components/ui/alerta";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogFooter } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { acoesDaSituacao, MOTIVO_EQUIPE_MAXIMO, type AcaoDaPessoa, type SituacaoDaPessoa } from "@/lib/equipe/regras";
import { NOME_DO_PERFIL, type Perfil } from "@/lib/permissoes";
import { cn } from "@/lib/utils";

import {
  acaoCancelarConvite,
  acaoDesativarAcesso,
  acaoEditarAcesso,
  acaoEnviarLinkDeSenha,
  acaoReativarAcesso,
  acaoRedefinirDuasEtapas,
  acaoReenviarConvite,
  type RespostaEquipe,
} from "./acoes";
import { DESCRICAO_DO_PERFIL } from "./convidar-pessoa";

export type PessoaDoMenu = {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  situacao: SituacaoDaPessoa;
  temFoto: boolean;
};

type Props = {
  pessoa: PessoaDoMenu;
  /** Serviços de que a pessoa é responsável (saem ao mudar de perfil, desativar ou cancelar). */
  servicos: string[];
  perfis: Perfil[];
  /** Nomes dos administradores gerais ativos, para a regra dos 2 (RN50). */
  admsAtivos: string[];
  minimoAdms: number;
  validadeConviteHoras: number;
  linkSenhaHoras: number;
};

type Janela = "editar" | "redefinir" | "desativar" | "bloqueio" | "reativar" | "reenviar" | "cancelar";

const CLASSE_DO_ITEM =
  "flex min-h-11 cursor-pointer flex-col items-start gap-0.5 rounded-[10px] px-3 py-2.5 outline-none data-[highlighted]:bg-fundo-superficie-alt";

/**
 * Menu de ações da pessoa em Equipe e perfis (Figma 264:40915; RF76, E41). Os itens mudam pela
 * situação. A permissão e a situação são conferidas de novo no servidor.
 */
export function AcoesDaPessoa(props: Props) {
  const { pessoa, admsAtivos, minimoAdms, linkSenhaHoras, validadeConviteHoras } = props;
  const [janela, setJanela] = React.useState<Janela | null>(null);
  const gatilho = React.useRef<HTMLButtonElement>(null);
  const primeiro = primeiroNome(pessoa.nome);

  // RN50 na tela (Figma 294:44216); o servidor confere de novo.
  const desativarBloqueado = pessoa.perfil === "ADM" && pessoa.situacao === "ativa" && admsAtivos.length <= minimoAdms;

  async function enviarLink() {
    const r = await acaoEnviarLinkDeSenha(pessoa.id).catch(() => ({ erro: SEM_CONEXAO.mensagem }));
    if (r.erro) toast.error(r.erro, { duration: Infinity, closeButton: true });
    else toast.success(`Link para nova senha enviado para ${pessoa.email}.`);
  }

  const ITEM: Record<AcaoDaPessoa, { janela?: Janela; titulo: string; ajuda: string; perigo?: boolean; aoEscolher?: () => void }> = {
    editar: { janela: "editar", titulo: "Editar acesso", ajuda: "Nome e perfil" },
    nova_senha: {
      titulo: "Enviar link para nova senha",
      ajuda: `Vale ${linkSenhaHoras} hora${linkSenhaHoras > 1 ? "s" : ""}. A pessoa recebe por e-mail`,
      aoEscolher: enviarLink,
    },
    redefinir_duas_etapas: { janela: "redefinir", titulo: "Redefinir duas etapas", ajuda: "Para quem perdeu o celular e os códigos" },
    desativar: {
      janela: desativarBloqueado ? "bloqueio" : "desativar",
      titulo: "Desativar acesso",
      ajuda: "Sai do painel na hora. Histórico mantido",
      perigo: true,
    },
    reenviar_convite: { janela: "reenviar", titulo: "Reenviar convite", ajuda: `Novo link de ${validadeConviteHoras} h. O anterior deixa de valer` },
    cancelar_convite: { janela: "cancelar", titulo: "Cancelar convite", ajuda: "O link deixa de valer", perigo: true },
    reativar: { janela: "reativar", titulo: "Reativar acesso", ajuda: "Volta a entrar com a senha de antes" },
  };
  const itens = acoesDaSituacao(pessoa.situacao).map((acao) => ITEM[acao]);

  /** Fechou a janela: o foco volta ao ⋯, se a pessoa ainda estiver na lista. */
  function devolverFoco(e: Event) {
    if (!gatilho.current?.isConnected) return;
    e.preventDefault();
    gatilho.current.focus();
  }

  const comum = { pessoa, primeiro, fechar: () => setJanela(null), devolverFoco };

  return (
    <>
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger asChild>
          <button
            ref={gatilho}
            type="button"
            aria-label={`Ações de ${pessoa.nome}`}
            className="alvo-toque inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] border border-borda-padrao text-texto-secundario outline-none hover:bg-fundo-superficie-alt focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <MoreHorizontal aria-hidden className="size-4" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            collisionPadding={12}
            className="z-50 flex w-[min(280px,calc(100vw-24px))] flex-col gap-0.5 rounded-[14px] border border-borda-padrao bg-fundo-superficie p-1.5 shadow-[0_12px_32px_rgb(11_20_36/0.16)]"
          >
            <DropdownMenu.Label className="truncate px-3 pt-1.5 pb-1 texto-etiqueta text-texto-terciario">{pessoa.nome}</DropdownMenu.Label>
            {itens.map((item) => (
              <DropdownMenu.Item
                key={item.titulo}
                onSelect={() => (item.aoEscolher ? item.aoEscolher() : setJanela(item.janela!))}
                className={CLASSE_DO_ITEM}
              >
                <span className={cn("texto-rotulo", item.perigo ? "text-status-perigo-texto" : "text-texto-primario")}>{item.titulo}</span>
                <span className="texto-pequeno text-texto-secundario">{item.ajuda}</span>
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      {janela === "editar" ? <EditarAcesso {...comum} servicos={props.servicos} perfis={props.perfis} /> : null}
      {janela === "redefinir" ? <RedefinirDuasEtapas {...comum} /> : null}
      {janela === "desativar" ? <DesativarAcesso {...comum} servicos={props.servicos} /> : null}
      {janela === "bloqueio" ? <RegraDosAdms {...comum} admsAtivos={admsAtivos} minimo={minimoAdms} /> : null}
      {janela === "reativar" ? (
        <Confirmacao
          {...comum}
          titulo={`Reativar o acesso de ${primeiro}?`}
          descricao={
            <>
              {primeiro} volta a entrar no painel com a senha e as duas etapas de antes. Se não lembrar a senha, use “Enviar link
              para nova senha”.
              {pessoa.perfil === "ATD" ? " Os serviços de que cuidava não voltam: marque de novo em Serviços." : null}
            </>
          }
          botao="Reativar acesso"
          acao={() => acaoReativarAcesso(pessoa.id)}
          sucesso={`Acesso de ${pessoa.nome} reativado.`}
        />
      ) : null}
      {janela === "reenviar" ? (
        <Confirmacao
          {...comum}
          titulo={`Reenviar o convite de ${primeiro}?`}
          descricao={`${pessoa.email} recebe um novo link, válido por ${validadeConviteHoras} horas. O link anterior deixa de valer.`}
          botao="Reenviar convite"
          acao={() => acaoReenviarConvite(pessoa.id)}
          sucesso={`Convite reenviado para ${pessoa.email}.`}
        />
      ) : null}
      {janela === "cancelar" ? (
        <Confirmacao
          {...comum}
          perigo
          titulo={`Cancelar o convite de ${primeiro}?`}
          descricao={
            <>
              O link deixa de valer e {pessoa.nome} sai da lista. Você pode convidar o mesmo e-mail de novo depois.
              {props.servicos.length > 0 ? ` ${primeiro} deixa de cuidar de: ${props.servicos.join(", ")}.` : null}
            </>
          }
          botao="Cancelar convite"
          voltar="Voltar"
          acao={() => acaoCancelarConvite(pessoa.id)}
          sucesso={`Convite de ${pessoa.nome} cancelado.`}
        />
      ) : null}
    </>
  );
}

type Comum = {
  pessoa: PessoaDoMenu;
  primeiro: string;
  fechar: () => void;
  devolverFoco: (e: Event) => void;
};

function subtitulo(pessoa: PessoaDoMenu) {
  return `${pessoa.nome} · ${pessoa.email} · ${NOME_DO_PERFIL[pessoa.perfil]}`;
}

/** Confirmação curta no padrão do E23 (AlertDialog). */
function Confirmacao({
  fechar,
  devolverFoco,
  titulo,
  descricao,
  botao,
  voltar = "Cancelar",
  perigo,
  acao,
  sucesso,
}: Pick<Comum, "fechar" | "devolverFoco"> & {
  titulo: string;
  descricao: React.ReactNode;
  botao: string;
  voltar?: string;
  perigo?: boolean;
  acao: () => Promise<RespostaEquipe>;
  sucesso: string;
}) {
  const [ocupado, setOcupado] = React.useState(false);
  const [erro, setErro] = React.useState<string>();

  async function confirmar() {
    setOcupado(true);
    const r = await acao().catch(() => ({ erro: SEM_CONEXAO.mensagem }));
    setOcupado(false);
    if (r.erro) return setErro(r.erro);
    toast.success(sucesso);
    fechar();
  }

  return (
    <AlertDialog open onOpenChange={(aberto) => !aberto && !ocupado && fechar()}>
      <AlertDialogContent
        icone={perigo ? "/painel/icone-lixeira.svg" : "/painel/icone-enviar.svg"}
        tom={perigo ? "perigo" : "neutro"}
        titulo={titulo}
        descricao={descricao}
        onCloseAutoFocus={devolverFoco}
      >
        {erro ? (
          <div className="px-6 pb-5">
            <Alerta tipo="erro" titulo="Não foi possível concluir">
              {erro}
            </Alerta>
          </div>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <Button variant="secundario" size="pequeno" disabled={ocupado}>
              {voltar}
            </Button>
          </AlertDialogCancel>
          <Button carregando={ocupado} variant={perigo ? "perigo" : "primario"} size="pequeno" disabled={ocupado} onClick={confirmar}>
            {ocupado ? "Aguarde…" : botao}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Modal com motivo obrigatório: Redefinir duas etapas (264:41460) e Desativar acesso (N5, 294:43696). */
function ModalComMotivo({
  pessoa,
  fechar,
  devolverFoco,
  titulo,
  texto,
  aviso,
  exemplo,
  botao,
  mensagemSemMotivo,
  acao,
  sucesso,
}: Comum & {
  titulo: string;
  texto: React.ReactNode;
  aviso: { titulo: string; texto: React.ReactNode };
  exemplo: string;
  botao: string;
  mensagemSemMotivo: string;
  acao: (motivo: string) => Promise<RespostaEquipe>;
  sucesso: string;
}) {
  const [ocupado, setOcupado] = React.useState(false);
  const [erro, setErro] = React.useState<{ texto: string; campo?: string }>();

  async function enviar(formulario: FormData) {
    const motivo = String(formulario.get("motivo") ?? "");
    // CA-US43.2: sem motivo, não confirma. O servidor confere de novo.
    if (!motivo.trim()) return setErro({ texto: mensagemSemMotivo, campo: "motivo" });
    setOcupado(true);
    const r = await acao(motivo).catch(() => ({ erro: SEM_CONEXAO.mensagem, campo: undefined }));
    setOcupado(false);
    if (r.erro) return setErro({ texto: r.erro, campo: r.campo });
    toast.success(sucesso);
    fechar();
  }

  const erroNoMotivo = erro?.campo === "motivo" ? erro.texto : undefined;
  return (
    <Dialog open onOpenChange={(aberto) => !aberto && !ocupado && fechar()}>
      <DialogContent onCloseAutoFocus={devolverFoco}>
        <form action={enviar} className="flex min-h-0 flex-col" noValidate>
          <DialogHeader titulo={titulo} descricao={subtitulo(pessoa)} />
          <DialogBody>
            {erro && !erroNoMotivo ? (
              <Alerta tipo="erro" titulo="Não foi possível concluir">
                {erro.texto}
              </Alerta>
            ) : null}
            <p className="texto-corpo text-texto-primario">{texto}</p>
            <Alerta tipo="aviso" titulo={aviso.titulo}>
              {aviso.texto}
            </Alerta>
            <Campo
              id="equipe-motivo"
              name="motivo"
              rotulo="Motivo (obrigatório)"
              placeholder={exemplo}
              autoComplete="off"
              maxLength={MOTIVO_EQUIPE_MAXIMO}
              ajuda="Fica registrado em Atividade, com seu nome e a data."
              erro={erroNoMotivo}
              required
            />
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="secundario" disabled={ocupado}>
                Cancelar
              </Button>
            </DialogClose>
            <Button carregando={ocupado} type="submit" variant="perigo" disabled={ocupado}>
              {ocupado ? "Aguarde…" : botao}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RedefinirDuasEtapas(props: Comum) {
  const { pessoa, primeiro } = props;
  return (
    <ModalComMotivo
      {...props}
      titulo="Redefinir duas etapas?"
      texto={`A verificação atual e os códigos de recuperação de ${primeiro} deixam de valer. No próximo acesso, ${primeiro} entra com e-mail e senha e ativa as duas etapas de novo, lendo um novo QR code.`}
      aviso={{
        titulo: `Confirme que é mesmo ${primeiro}`,
        texto: "Antes de redefinir, confirme a identidade por telefone ou pessoalmente. Pedidos só por mensagem podem ser golpe.",
      }}
      exemplo="Ex.: perdeu o celular e os códigos"
      botao="Redefinir verificação"
      mensagemSemMotivo="Escreva o motivo para redefinir."
      acao={(motivo) => acaoRedefinirDuasEtapas(pessoa.id, motivo)}
      sucesso={`Duas etapas de ${pessoa.nome} redefinidas. ${primeiro} recebeu um e-mail com o aviso.`}
    />
  );
}

function DesativarAcesso(props: Comum & { servicos: string[] }) {
  const { pessoa, primeiro, servicos } = props;
  return (
    <ModalComMotivo
      {...props}
      titulo={`Desativar o acesso de ${primeiro}?`}
      texto={`${primeiro} deixa de entrar no painel na hora, e a sessão aberta é encerrada.${pessoa.temFoto ? " A foto de perfil é apagada." : ""} O que publicou continua no site e o histórico fica em Atividade. Você pode reativar o acesso depois.`}
      aviso={{
        titulo: "Confira antes de desativar",
        texto:
          servicos.length > 0
            ? `${primeiro} deixa de cuidar de: ${servicos.join(", ")}. Escolha outra pessoa em Serviços.`
            : `Os rascunhos de ${primeiro} ficam guardados e podem ser assumidos por outra pessoa da Comunicação.`,
      }}
      exemplo="Ex.: saiu da equipe de comunicação"
      botao="Desativar acesso"
      mensagemSemMotivo="Escreva o motivo para desativar."
      acao={(motivo) => acaoDesativarAcesso(pessoa.id, motivo)}
      sucesso={`Acesso de ${pessoa.nome} desativado.`}
    />
  );
}

/** Não dá para desativar: sobrariam menos administradores gerais que o mínimo (Figma 294:44216, RN50). */
function RegraDosAdms({ pessoa, primeiro, fechar, devolverFoco, admsAtivos, minimo }: Comum & { admsAtivos: string[]; minimo: number }) {
  return (
    <AlertDialog open onOpenChange={(aberto) => !aberto && fechar()}>
      <AlertDialogContent
        icone="/painel/icone-alerta.svg"
        tom="perigo"
        titulo={`Não dá para desativar ${primeiro}`}
        descricao={`O painel precisa ter sempre pelo menos ${minimo} administradores gerais ativos. Hoje são ${admsAtivos.length}: ${juntar(admsAtivos)}.`}
        onCloseAutoFocus={devolverFoco}
      >
        <div className="px-6 pb-5">
          <Alerta tipo="erro" titulo={`Regra dos ${minimo} administradores`}>
            Primeiro dê o perfil Administrador geral a outra pessoa. Depois disso, você poderá desativar o acesso de {pessoa.nome}.
          </Alerta>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel asChild>
            <Button variant="secundario" size="pequeno">
              Entendi
            </Button>
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Editar acesso (Figma 202:31493, E41): nome e perfil. O e-mail é o login e fica só para leitura. */
function EditarAcesso({ pessoa, primeiro, fechar, devolverFoco, servicos, perfis }: Comum & { servicos: string[]; perfis: Perfil[] }) {
  const [perfil, setPerfil] = React.useState<Perfil>(pessoa.perfil);
  const [ocupado, setOcupado] = React.useState(false);
  const [erro, setErro] = React.useState<{ texto: string; campo?: string }>();
  const saiDosServicos = pessoa.perfil === "ATD" && perfil !== "ATD" && servicos.length > 0;

  async function enviar(formulario: FormData) {
    setOcupado(true);
    const r = await acaoEditarAcesso(pessoa.id, { nome: String(formulario.get("nome") ?? ""), perfil }).catch(() => ({ erro: SEM_CONEXAO.mensagem, campo: undefined }));
    setOcupado(false);
    if (r.erro) return setErro({ texto: r.erro, campo: r.campo });
    toast.success(`Acesso de ${pessoa.nome} atualizado.`);
    fechar();
  }

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && !ocupado && fechar()}>
      <DialogContent onCloseAutoFocus={devolverFoco}>
        <form action={enviar} className="flex min-h-0 flex-col" noValidate>
          <DialogHeader titulo="Editar acesso" descricao={subtitulo(pessoa)} />
          <DialogBody>
            {erro && erro.campo !== "nome" ? (
              <Alerta tipo="erro" titulo="As alterações não foram salvas">
                {erro.texto}
              </Alerta>
            ) : null}
            <Campo
              id="editar-nome"
              name="nome"
              rotulo="Nome *"
              autoComplete="off"
              defaultValue={pessoa.nome}
              erro={erro?.campo === "nome" ? erro.texto : undefined}
              required
            />
            <Campo
              id="editar-email"
              rotulo="E-mail de trabalho"
              icone="/painel/icone-email.svg"
              value={pessoa.email}
              readOnly
              ajuda="O e-mail é o login e não muda aqui. Para trocar, desative e convide de novo."
            />
            <fieldset className="flex flex-col gap-2.5">
              <legend className="mb-2.5 texto-rotulo text-texto-primario">Perfil *</legend>
              <RadioGroup value={perfil} onValueChange={(valor) => setPerfil(valor as Perfil)}>
                {perfis.map((opcao) => {
                  const marcado = perfil === opcao;
                  return (
                    <Label
                      key={opcao}
                      htmlFor={`editar-perfil-${opcao}`}
                      className={cn(
                        "cursor-pointer items-start gap-3 rounded-[12px] border px-3.5 py-3 transition-colors",
                        marcado
                          ? "border-2 border-destaque-azul bg-destaque-azul-suave px-[13px] py-[11px]"
                          : "border-borda-padrao hover:bg-fundo-superficie-alt",
                      )}
                    >
                      <RadioGroupItem id={`editar-perfil-${opcao}`} value={opcao} className="mt-0.5" />
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="texto-titulo-card-pequeno text-texto-primario">{NOME_DO_PERFIL[opcao]}</span>
                        <span className="texto-pequeno font-medium text-texto-secundario">{DESCRICAO_DO_PERFIL[opcao]}</span>
                      </span>
                    </Label>
                  );
                })}
              </RadioGroup>
            </fieldset>
            {saiDosServicos ? (
              <Alerta tipo="aviso" titulo={`${primeiro} deixa de cuidar dos serviços`}>
                Ao sair do Atendimento, {primeiro} deixa de ser responsável por: {servicos.join(", ")}. Escolha outra pessoa em
                Serviços.
              </Alerta>
            ) : (
              <Alerta tipo="informacao" titulo="A mudança vale na hora">
                O menu e as permissões de {primeiro} mudam no próximo clique no painel.
              </Alerta>
            )}
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="secundario" disabled={ocupado}>
                Cancelar
              </Button>
            </DialogClose>
            <Button carregando={ocupado} type="submit" disabled={ocupado}>
              {ocupado ? "Salvando…" : "Salvar alterações"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function primeiroNome(nome: string) {
  return nome.trim().split(/\s+/)[0] ?? nome;
}

/** "Ana", "Ana e Bia", "Ana, Bia e Caio". */
function juntar(nomes: string[]) {
  return nomes.length <= 1 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
}
