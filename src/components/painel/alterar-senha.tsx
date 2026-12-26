"use client";

import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";

import { acaoAlterarSenha, type RespostaDaConta } from "@/app/painel/(painel)/acoes-da-conta";
import { rolagemSuave } from "@/components/movimento";
import { CamposNovaSenha } from "@/components/painel/campos-nova-senha";
import { JanelaDaConta } from "@/components/painel/janela-da-conta";
import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";

/** O que os formulários de senha da conta precisam saber, lido no servidor (Parametro, RN47). */
export type RegrasDaSenha = { email: string; minimo: number; ultimasSenhas: number };

/** Alterar senha pelo menu da conta (US45, E98): a senha atual, a nova e a confirmação. */
export function AlterarSenha({
  grande,
  nome,
  regras,
  aberto,
  aoMudar,
}: {
  grande: boolean;
  nome: string;
  regras: RegrasDaSenha;
  aberto: boolean;
  aoMudar: (aberto: boolean) => void;
}) {
  const [erro, setErro] = React.useState<Extract<RespostaDaConta, { ok: false }> | null>(null);
  const [salvando, setSalvando] = React.useState(false);
  const aviso = React.useRef<HTMLDivElement>(null);

  // Leva a pessoa ao erro: o foco no campo e o aviso no alto à vista (a folha do celular rola por dentro).
  React.useEffect(() => {
    if (!erro) return;
    if (erro.campo) document.getElementById(erro.campo)?.focus();
    aviso.current?.scrollIntoView({ block: "nearest", behavior: rolagemSuave() });
  }, [erro]);

  const salvar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (salvando) return;
    setErro(null);
    setSalvando(true);
    const r = await acaoAlterarSenha(new FormData(e.currentTarget)).catch(() => ({ ok: false as const, erro: SEM_CONEXAO.mensagem }));
    setSalvando(false);
    if (!r.ok) {
      setErro(r);
      return;
    }
    toast.success("Senha alterada. As outras sessões foram encerradas.");
    aoMudar(false);
  };

  return (
    <JanelaDaConta
      grande={grande}
      focoInicial="senha-atual"
      titulo="Alterar senha"
      descricao="Você continua conectado aqui. As outras sessões abertas são encerradas."
      aberto={aberto}
      travada={salvando}
      aoMudar={aoMudar}
      aoEnviar={(e) => void salvar(e)}
      rodape={
        <>
          <Button type="button" variant="secundario" disabled={salvando} onClick={() => aoMudar(false)}>
            Cancelar
          </Button>
          <Button type="submit" carregando={salvando} disabled={salvando}>
            {salvando ? "Salvando…" : "Salvar senha"}
          </Button>
        </>
      }
    >
      {erro ? (
        <div ref={aviso}>
          <Alerta tipo="erro" titulo="Não foi possível alterar a senha">
            {erro.erro}
          </Alerta>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <Campo
          id="senha-atual"
          name="atual"
          type="password"
          rotulo="Senha atual *"
          icone="/painel/icone-cadeado-campo.svg"
          autoComplete="current-password"
          erro={erro?.campo === "senha-atual" ? erro.erro : undefined}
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
      <CamposNovaSenha
        pessoa={{ nome, email: regras.email }}
        minimo={regras.minimo}
        ultimasSenhas={regras.ultimasSenhas}
        rotuloConfirmacao="Confirmar nova senha *"
        erros={erro?.campo ? { [erro.campo]: erro.erro } : undefined}
      />
    </JanelaDaConta>
  );
}
