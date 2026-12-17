"use client";

import * as React from "react";
import { toast } from "sonner";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { conferirPessoa, type CampoDaPessoa, type CamposPessoa } from "@/lib/pessoas-atendidas/regras";

import { acaoSalvarPessoa } from "../acoes";
import { CamposDaPessoa } from "../campos-da-pessoa";
import { PainelLateral } from "../painel-lateral";

/** O que o formulário abre: um titular novo, um dependente novo de um titular, ou a edição de alguém. */
export type PessoaEmEdicao =
  | { modo: "novo"; campos: CamposPessoa }
  | { modo: "dependente"; titular: string; campos: CamposPessoa }
  | { modo: "editar"; id: string; campos: CamposPessoa };

const TITULO: Record<PessoaEmEdicao["modo"], string> = {
  novo: "Cadastrar pessoa",
  dependente: "Acrescentar dependente",
  editar: "Editar cadastro",
};

/**
 * O formulário de pessoa atendida (E67), no painel à direita (folha de baixo no celular, E50). Confere os
 * campos antes de enviar; o servidor confere de novo e grava a Atividade com o de/para.
 */
export function FormularioPessoa({
  emEdicao,
  origem,
  aoFechar,
  aoSalvar,
}: {
  emEdicao: PessoaEmEdicao;
  origem: React.RefObject<HTMLElement | null>;
  aoFechar: () => void;
  aoSalvar: () => void;
}) {
  const [campos, setCampos] = React.useState(emEdicao.campos);
  const [erro, setErro] = React.useState<{ mensagem: string; campo?: CampoDaPessoa } | null>(null);
  const [gravando, setGravando] = React.useState(false);

  const focarCampo = (campo: CampoDaPessoa) => requestAnimationFrame(() => document.getElementById(`pessoa-${campo}`)?.focus());

  const salvar = async () => {
    const conferido = conferirPessoa(campos);
    if (!conferido.ok) {
      setErro({ mensagem: conferido.mensagem, campo: conferido.campo });
      focarCampo(conferido.campo);
      return;
    }
    setGravando(true);
    setErro(null);
    const r = await acaoSalvarPessoa({ id: emEdicao.modo === "editar" ? emEdicao.id : undefined, campos }).catch(() => SEM_CONEXAO);
    setGravando(false);
    if (r.tipo === "erro") {
      const campo = "campo" in r ? (r.campo as CampoDaPessoa | undefined) : undefined;
      setErro({ mensagem: r.mensagem, campo });
      if (campo) focarCampo(campo);
      return;
    }
    toast.success(emEdicao.modo === "editar" ? `Cadastro atualizado: ${conferido.dados.nome}.` : `Cadastro salvo: ${conferido.dados.nome}.`);
    aoSalvar();
  };

  return (
    <PainelLateral
      aberto
      aoMudar={(v) => (v ? null : aoFechar())}
      origem={origem}
      titulo={TITULO[emEdicao.modo]}
      descricao={emEdicao.modo === "dependente" ? `Dependente de ${emEdicao.titular}.` : "Sem CPF: a recepção confere a filiação na hora."}
      aoEnviar={() => void salvar()}
      botoes={
        <>
          <Button type="button" variant="secundario" disabled={gravando} onClick={aoFechar} className="flex-1 sm:flex-none">
            Cancelar
          </Button>
          <Button carregando={gravando} type="submit" disabled={gravando} className="flex-1 sm:flex-none">
            {gravando ? "Salvando…" : "Salvar"}
          </Button>
        </>
      }
    >
      {erro && !erro.campo ? (
        <Alerta tipo="erro" titulo="Não foi possível salvar">
          {erro.mensagem}
        </Alerta>
      ) : null}
      <CamposDaPessoa
        valores={campos}
        erro={erro}
        aoMudar={(mudanca) => {
          setCampos((c) => ({ ...c, ...mudanca }));
          if (erro?.campo && erro.campo in mudanca) setErro(null);
        }}
      />
    </PainelLateral>
  );
}
