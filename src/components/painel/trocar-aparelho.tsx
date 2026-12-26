"use client";

import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";

import { acaoCancelarTroca, acaoComecarTroca, acaoConcluirTroca } from "@/app/painel/(painel)/acoes-da-conta";
import { rolagemSuave } from "@/components/movimento";
import { CampoCodigo } from "@/components/painel/campo-codigo";
import { CodigosParaGuardar, GuardeiOsCodigos } from "@/components/painel/codigos-para-guardar";
import { JanelaDaConta } from "@/components/painel/janela-da-conta";
import { QrEChave } from "@/components/painel/qr-e-chave";
import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";

type Passo =
  | { nome: "provar" }
  | { nome: "ler"; qrSvg: string; chave: string; valeAte: string }
  | { nome: "guardar"; codigos: string[] };

const TOPO = "troca-topo";
const TEXTOS = {
  provar: { titulo: "Trocar o aparelho das duas etapas", descricao: "Passo 1 de 3. Primeiro, confirme que é você." },
  ler: { titulo: "Leia o QR code no aparelho novo", descricao: "Passo 2 de 3. O aparelho antigo vale até você terminar este passo." },
  guardar: { titulo: "Guarde seus códigos novos", descricao: "Passo 3 de 3. O aparelho novo já está valendo, e as outras sessões foram encerradas." },
} as const;

/**
 * Trocar o aparelho das duas etapas pelo menu da conta (US45, E98): a senha e um código, o QR code do
 * aparelho novo e os códigos de recuperação novos. O passo fica aqui, e não na janela: ao girar o
 * tablet, ela vira folha, e os códigos só aparecem uma vez.
 */
export function TrocarAparelho({ grande, aberto, aoFechar }: { grande: boolean; aberto: boolean; aoFechar: () => void }) {
  const [passo, setPasso] = React.useState<Passo>({ nome: "provar" });
  const [comRecuperacao, setComRecuperacao] = React.useState(false);
  const [guardei, setGuardei] = React.useState(false);
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState<{ texto: string; campo?: string; codigo?: boolean } | null>(null);
  // A conexão caiu no fim do passo 2: o servidor pode ter concluído a troca sem a resposta chegar.
  const semResposta = React.useRef(false);

  // O passo novo começa do alto, e o leitor de tela segue dali. No celular, o teclado não sobe por cima do QR code.
  const passoAnterior = React.useRef(passo.nome);
  React.useEffect(() => {
    if (passoAnterior.current === passo.nome) return;
    passoAnterior.current = passo.nome;
    document.getElementById(TOPO)?.focus();
  }, [passo.nome]);
  React.useEffect(() => {
    if (!erro) return;
    if (erro.campo) document.getElementById(erro.campo)?.focus();
    document.getElementById(TOPO)?.scrollIntoView({ block: "start", behavior: rolagemSuave() });
  }, [erro]);

  const provar = async (dados: FormData) => {
    const r = await acaoComecarTroca(dados).catch(() => null);
    if (!r) return setErro({ texto: SEM_CONEXAO.mensagem });
    if (!r.ok) return setErro({ texto: r.erro, campo: r.campo, codigo: r.codigo });
    semResposta.current = false;
    setPasso({ nome: "ler", qrSvg: r.qrSvg, chave: r.chave, valeAte: r.valeAte });
  };

  const ler = async (dados: FormData) => {
    const r = await acaoConcluirTroca(dados).catch(() => null);
    if (!r) {
      semResposta.current = true;
      return setErro({ texto: SEM_CONEXAO.mensagem });
    }
    if (r.ok) return setPasso({ nome: "guardar", codigos: r.codigos });
    if ("erro" in r) return setErro({ texto: r.erro, codigo: r.codigo });
    setErro({
      texto: semResposta.current
        ? "A conexão caiu no meio da troca. Se o código foi aceito, o aparelho novo já está valendo: comece de novo com um código dele, para receber os códigos de recuperação. Se não, use o aparelho antigo."
        : "Este QR code não vale mais. Nada mudou: o aparelho antigo continua valendo. Comece de novo.",
    });
    setPasso({ nome: "provar" });
  };

  const enviar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviando) return;
    if (passo.nome === "guardar") {
      if (!guardei) return;
      toast.success("Aparelho das duas etapas trocado.");
      return aoFechar();
    }
    const dados = new FormData(e.currentTarget);
    setErro(null);
    setEnviando(true);
    await (passo.nome === "provar" ? provar(dados) : ler(dados));
    setEnviando(false);
  };

  const erroDoCodigo = erro?.codigo ? erro.texto : undefined;

  const desistir = () => {
    // Sem conexão, vale o prazo do servidor (10 minutos).
    if (passo.nome === "ler") void acaoCancelarTroca().catch(() => {});
    aoFechar();
  };

  return (
    <JanelaDaConta
      grande={grande}
      focoInicial={passo.nome === "provar" ? "troca-senha" : TOPO}
      titulo={TEXTOS[passo.nome].titulo}
      descricao={TEXTOS[passo.nome].descricao}
      aberto={aberto}
      travada={enviando || passo.nome === "guardar"}
      aoMudar={(abrir) => !abrir && desistir()}
      aoEnviar={(e) => void enviar(e)}
      rodape={
        passo.nome === "guardar" ? (
          <Button type="submit" disabled={!guardei}>
            Concluir
          </Button>
        ) : (
          <>
            <Button type="button" variant="secundario" disabled={enviando} onClick={desistir}>
              Cancelar
            </Button>
            <Button type="submit" carregando={enviando} disabled={enviando}>
              {enviando ? "Conferindo…" : passo.nome === "provar" ? "Continuar" : "Trocar aparelho"}
            </Button>
          </>
        )
      }
    >
      <div id={TOPO} tabIndex={-1} className="flex scroll-mt-6 flex-col gap-[18px] outline-none empty:hidden">
        {erro ? (
          <Alerta tipo="erro" titulo="Não foi possível continuar">
            {erro.texto}
          </Alerta>
        ) : null}
        {passo.nome === "ler" ? (
          <p className="texto-pequeno text-texto-secundario">
            No aparelho novo, abra um aplicativo autenticador (Google Authenticator, Microsoft Authenticator ou similar),
            toque em adicionar e leia o QR code. Ele vale até as {passo.valeAte}.
          </p>
        ) : null}
        {passo.nome === "guardar" ? (
          <p className="texto-pequeno text-texto-secundario">
            Se perder o celular, use um destes códigos no lugar do código do aplicativo. Cada código funciona uma vez. Os
            códigos antigos não valem mais.
          </p>
        ) : null}
      </div>

      {passo.nome === "provar" ? (
        <>
          <div className="flex flex-col gap-2">
            <Campo
              id="troca-senha"
              name="atual"
              type="password"
              rotulo="Senha atual *"
              icone="/painel/icone-cadeado-campo.svg"
              autoComplete="current-password"
              erro={erro?.campo ? erro.texto : undefined}
              required
            />
            <p className="texto-pequeno text-texto-secundario">
              Não lembra?{" "}
              <Link href="/painel/entrar/esqueci" className="alvo-toque text-destaque-azul underline underline-offset-2">
                Peça uma nova senha por e-mail
              </Link>
              . Trocar pelo link encerra todas as sessões, também esta.
            </p>
          </div>
          <input type="hidden" name="tipo" value={comRecuperacao ? "recuperacao" : "app"} />
          {comRecuperacao ? (
            <Campo
              id="troca-recuperacao"
              name="codigo"
              rotulo="Código de recuperação *"
              placeholder="XXXXX-XXXXX"
              erro={erroDoCodigo}
              ajuda="Um dos códigos que você guardou ao ativar a verificação."
              autoComplete="one-time-code"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={16}
              className="[&_input]:uppercase"
              required
            />
          ) : (
            <div className="flex flex-col gap-2">
              <p className="texto-rotulo text-texto-primario">Código do aplicativo, no aparelho atual *</p>
              <CampoCodigo name="codigo" focar={false} erro={erroDoCodigo} />
            </div>
          )}
          <button
            type="button"
            className="alvo-toque self-start text-left texto-rotulo text-destaque-azul underline underline-offset-2"
            onClick={() => {
              setComRecuperacao(!comRecuperacao);
              setErro(null);
            }}
          >
            {comRecuperacao ? "Usar o código do aplicativo" : "Sem o aparelho atual? Use um código de recuperação"}
          </button>
          <p className="texto-pequeno text-texto-secundario">
            Sem o aparelho e sem os códigos? Fale com o administrador geral para redefinir a verificação.
          </p>
        </>
      ) : null}

      {passo.nome === "ler" ? (
        <>
          <QrEChave chave={passo.chave} qrSvg={passo.qrSvg} />
          <div className="flex flex-col gap-2">
            <p className="texto-rotulo text-texto-primario">Digite o código de 6 números que aparece no aparelho novo *</p>
            <CampoCodigo name="codigo" focar={false} erro={erroDoCodigo} />
          </div>
        </>
      ) : null}

      {passo.nome === "guardar" ? (
        <>
          <CodigosParaGuardar codigos={passo.codigos} />
          <Alerta tipo="aviso" titulo="Eles não aparecem de novo">
            Guarde antes de sair desta página. Se perder os códigos, troque o aparelho de novo para receber outros.
          </Alerta>
          <GuardeiOsCodigos marcado={guardei} aoMudar={setGuardei} />
        </>
      ) : null}
    </JanelaDaConta>
  );
}
