"use client";

import { Campo } from "@/components/ui/campo";
import { LIMITES_DA_PESSOA, type CampoDaPessoa, type CamposPessoa } from "@/lib/pessoas-atendidas/regras";

export const pessoaVazia = (titularId: string | null = null): CamposPessoa => ({
  nome: "",
  celular: "",
  empresa: "",
  matricula: "",
  titularId,
  parentesco: "",
});

/**
 * Os campos do cadastro de pessoa atendida (E67): titular com nome, celular e empresa (matrícula opcional);
 * dependente com nome e parentesco (celular opcional). Sem CPF. Usado na aba Pessoas atendidas e no
 * Novo agendamento. `prefixo` separa os ids quando os dois aparecem na mesma tela.
 */
export function CamposDaPessoa({
  valores,
  aoMudar,
  erro,
  prefixo = "pessoa",
}: {
  valores: CamposPessoa;
  aoMudar: (mudanca: Partial<CamposPessoa>) => void;
  erro?: { mensagem: string; campo?: CampoDaPessoa } | null;
  prefixo?: string;
}) {
  const dependente = valores.titularId !== null;
  const erroNo = (campo: CampoDaPessoa) => (erro?.campo === campo ? erro.mensagem : undefined);
  return (
    <>
      <Campo
        id={`${prefixo}-nome`}
        rotulo="Nome *"
        value={valores.nome}
        maxLength={LIMITES_DA_PESSOA.nome}
        autoComplete="off"
        erro={erroNo("nome")}
        onChange={(e) => aoMudar({ nome: e.target.value })}
      />
      {dependente ? (
        <Campo
          id={`${prefixo}-parentesco`}
          rotulo="Parentesco *"
          value={valores.parentesco}
          maxLength={LIMITES_DA_PESSOA.parentesco}
          autoComplete="off"
          placeholder="Ex.: Filho, Esposa"
          erro={erroNo("parentesco")}
          onChange={(e) => aoMudar({ parentesco: e.target.value })}
        />
      ) : null}
      <Campo
        id={`${prefixo}-celular`}
        rotulo={dependente ? "Celular" : "Celular *"}
        value={valores.celular}
        inputMode="tel"
        type="tel"
        autoComplete="off"
        placeholder="(77) 98888-1234"
        ajuda={dependente ? "Opcional: sem celular, vale o do titular." : "Com DDD. Serve para achar a pessoa depois."}
        erro={erroNo("celular")}
        onChange={(e) => aoMudar({ celular: e.target.value })}
      />
      {dependente ? null : (
        <>
          <Campo
            id={`${prefixo}-empresa`}
            rotulo="Empresa *"
            value={valores.empresa}
            maxLength={LIMITES_DA_PESSOA.empresa}
            autoComplete="off"
            placeholder="Onde a pessoa trabalha"
            erro={erroNo("empresa")}
            onChange={(e) => aoMudar({ empresa: e.target.value })}
          />
          <Campo
            id={`${prefixo}-matricula`}
            rotulo="Matrícula no sindicato"
            value={valores.matricula}
            maxLength={LIMITES_DA_PESSOA.matricula}
            autoComplete="off"
            ajuda="Opcional. Não peça CPF: o cadastro guarda só o necessário."
            erro={erroNo("matricula")}
            onChange={(e) => aoMudar({ matricula: e.target.value })}
          />
        </>
      )}
    </>
  );
}
