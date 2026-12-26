"use client";

import { useActionState, useState } from "react";

import { Eyebrow } from "@/components/painel/moldura-acesso";
import { CampoCodigo } from "@/components/painel/campo-codigo";
import { CodigosParaGuardar, GuardeiOsCodigos } from "@/components/painel/codigos-para-guardar";
import { QrEChave } from "@/components/painel/qr-e-chave";
import { comConexao } from "@/components/painel/sem-conexao";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";

import type { EstadoConcluir, EstadoDuasEtapas } from "./acoes";

type Acao<E> = (anterior: E, formulario: FormData) => Promise<E>;

type Props = {
  chave: string;
  qrSvg: string;
  /** "Convite · etapa 2 de 2" ou, depois de o ADM redefinir, "Verificação em duas etapas" (E41). */
  eyebrow: string;
  confirmar: Acao<EstadoDuasEtapas>;
  concluir: Acao<EstadoConcluir>;
  /** O token do convite, que as ações conferem de novo. A reativação (E41) usa só a sessão. */
  token?: string;
};

/**
 * Passo 2 do convite (Figma 262:40216): QR code, chave para digitar e o primeiro código.
 * Ao acertar, mostra os códigos de recuperação (Figma 262:40453). Eles vêm só na resposta da
 * ação e ficam só nesta tela: recarregar a página não os mostra de novo (CA-US40.3).
 * Serve também para ativar de novo depois de o ADM redefinir as duas etapas (E41).
 */
export function AtivarDuasEtapas({ token, chave, qrSvg, eyebrow, confirmar, concluir }: Props) {
  const [estado, enviar, enviando] = useActionState<EstadoDuasEtapas, FormData>(comConexao(confirmar), {});

  if (estado.codigos) return <GuardarCodigos token={token} codigos={estado.codigos} concluir={concluir} />;

  return (
    <>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1 className="texto-titulo-secao-mobile text-texto-primario lg:texto-titulo-secao">Ative as duas etapas</h1>
      <p className="texto-corpo text-texto-secundario">
        No celular, abra um aplicativo autenticador (Google Authenticator, Microsoft Authenticator ou similar), toque em
        adicionar e leia o QR code.
      </p>

      <QrEChave chave={chave} qrSvg={qrSvg} />

      <form action={enviar} className="flex flex-col gap-[18px]">
        {token ? <input type="hidden" name="token" value={token} /> : null}
        {estado.erro ? (
          <Alerta tipo="erro" titulo="Não foi possível ativar">
            {estado.erro}
          </Alerta>
        ) : null}
        <p className="texto-rotulo text-texto-primario">Digite o código de 6 números que aparece no aplicativo</p>
        <CampoCodigo name="codigo" invalido={Boolean(estado.erro)} />
        <Button carregando={enviando} type="submit" className="w-full" disabled={enviando}>
          {enviando ? "Conferindo…" : "Ativar e continuar"}
        </Button>
      </form>
      <p className="texto-pequeno text-texto-secundario">
        A verificação é obrigatória para toda a equipe. Sem ela, não é possível entrar no painel.
      </p>
    </>
  );
}

function GuardarCodigos({ token, codigos, concluir }: { token?: string; codigos: string[]; concluir: Acao<EstadoConcluir> }) {
  const [estado, enviar, enviando] = useActionState<EstadoConcluir, FormData>(comConexao(concluir), {});
  const [guardei, setGuardei] = useState(false);

  return (
    <>
      <Eyebrow>Último passo</Eyebrow>
      <h1 className="texto-titulo-secao-mobile text-texto-primario lg:texto-titulo-secao">Guarde seus códigos</h1>
      <p className="texto-corpo text-texto-secundario">
        Se perder o celular, use um destes códigos no lugar do código do aplicativo. Cada código funciona uma vez.
      </p>

      <CodigosParaGuardar codigos={codigos} />

      <Alerta tipo="aviso" titulo="Eles não aparecem de novo">
        Sem o celular e sem os códigos, só o administrador geral pode redefinir sua verificação.{" "}
        {/* E37: confirmar de novo gera outros códigos (correcoes-figma.md). */}
        Se você recarregar esta página antes de confirmar, serão gerados códigos novos e os anteriores deixam de valer.
      </Alerta>

      <form action={enviar} className="flex flex-col gap-[18px]">
        {token ? <input type="hidden" name="token" value={token} /> : null}
        {estado.erro ? (
          <Alerta tipo="erro" titulo="Ainda não dá para entrar">
            {estado.erro}
          </Alerta>
        ) : null}
        <GuardeiOsCodigos marcado={guardei} aoMudar={setGuardei} />
        <Button carregando={enviando} type="submit" className="w-full" disabled={!guardei || enviando}>
          {enviando ? "Entrando…" : "Entrar no painel"}
        </Button>
      </form>
    </>
  );
}
