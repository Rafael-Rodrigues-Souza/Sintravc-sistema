"use client";

import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import * as React from "react";
import { toast } from "sonner";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { useTelaGrande } from "@/components/painel/use-tela-grande";
import { SeloCategoria } from "@/components/selo-categoria";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Drawer, DrawerBody, DrawerContent, DrawerHeader } from "@/components/ui/drawer";
import type { CategoriaDaLista } from "@/lib/categorias";
import { CORES_DA_CATEGORIA, ESCOPOS, type CorDaCategoria, type Escopo } from "@/lib/categorias/regras";
import { cn } from "@/lib/utils";

import { acaoSalvarCategoria } from "./acoes";

/** “Onde aparece” (E15, P1, E72): um ou mais lugares. */
const LUGARES: Record<Escopo, { nome: string; ajuda: string }> = {
  noticias: { nome: "Notícias", ajuda: "Filtros da página Notícias" },
  documentos: { nome: "Documentos", ajuda: "Editais, acordos e convenções" },
  radio: { nome: "Rádio Chofer", ajuda: "Temas dos episódios" },
  beneficios: { nome: "Benefícios", ajuda: "Categorias dos parceiros" },
};

const NOME_DA_COR: Record<CorDaCategoria, string> = {
  azul: "Azul",
  marinho: "Marinho",
  amarelo: "Amarelo",
  vermelho: "Vermelho",
  aviso: "Amarelo-claro",
};

const NOME_MAX = 40;

type Campos = { nome: string; cor: CorDaCategoria; escopos: Escopo[] };
type CampoComErro = keyof Campos;

/** Nova categoria e edição (Figma 117:3453). Abaixo de lg, folha inferior (E50). */
export function ModalCategoria({
  aberto,
  categoria,
  aoMudar,
  aoSalvar,
  voltarPara,
}: {
  aberto: boolean;
  categoria: CategoriaDaLista | null;
  aoMudar: (aberto: boolean) => void;
  aoSalvar: () => void;
  /** Aberto pelo menu ⋯: ao fechar, o foco volta ao botão do menu (o item do menu já não existe). */
  voltarPara?: HTMLElement | null;
}) {
  const grande = useTelaGrande();
  const titulo = categoria ? "Editar categoria" : "Nova categoria";
  const descricao = "Aparece nos filtros do site e nas etiquetas dos cartões.";
  const devolverFoco = (e: Event) => {
    if (!voltarPara?.isConnected) return;
    e.preventDefault();
    voltarPara.focus();
  };
  const corpo = (
    <Corpo key={categoria?.id ?? `nova-${aberto}`} categoria={categoria} grande={grande} aoSalvar={aoSalvar} aoCancelar={() => aoMudar(false)} />
  );

  if (grande) {
    return (
      <Dialog open={aberto} onOpenChange={aoMudar}>
        <DialogContent className="max-w-[560px]" onCloseAutoFocus={devolverFoco}>
          <DialogHeader titulo={titulo} descricao={descricao} />
          {corpo}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open={aberto} onOpenChange={aoMudar} repositionInputs={false}>
      <DrawerContent onCloseAutoFocus={devolverFoco}>
        <DrawerHeader titulo={titulo} descricao={descricao} />
        {corpo}
      </DrawerContent>
    </Drawer>
  );
}

function Corpo({
  categoria,
  grande,
  aoSalvar,
  aoCancelar,
}: {
  categoria: CategoriaDaLista | null;
  grande: boolean;
  aoSalvar: () => void;
  aoCancelar: () => void;
}) {
  const [campos, setCampos] = React.useState<Campos>({
    nome: categoria?.nome ?? "",
    cor: (CORES_DA_CATEGORIA as readonly string[]).includes(categoria?.cor ?? "") ? (categoria!.cor as CorDaCategoria) : "azul",
    escopos: categoria?.escopos ?? [],
  });
  const [erro, setErro] = React.useState<{ mensagem: string; campo?: CampoComErro } | null>(null);
  const [gravando, setGravando] = React.useState(false);
  const erroNo = (campo: CampoComErro) => (erro?.campo === campo ? erro.mensagem : undefined);

  const marcar = (escopo: Escopo, marcado: boolean) =>
    setCampos((c) => ({ ...c, escopos: marcado ? ESCOPOS.filter((e) => e === escopo || c.escopos.includes(e)) : c.escopos.filter((e) => e !== escopo) }));

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: { mensagem: string; campo: CampoComErro } | null = !campos.nome.trim()
      ? { mensagem: "Escreva o nome da categoria.", campo: "nome" }
      : campos.escopos.length === 0
        ? { mensagem: "Marque pelo menos um lugar onde a categoria aparece.", campo: "escopos" }
        : null;
    if (local) {
      setErro(local);
      document.getElementById(`categoria-${local.campo}`)?.focus();
      return;
    }
    setGravando(true);
    setErro(null);
    const r = await acaoSalvarCategoria({ id: categoria?.id, ...campos }).catch(() => SEM_CONEXAO);
    setGravando(false);
    if (r.tipo === "erro") {
      const campo = "campo" in r ? (r.campo as CampoComErro | undefined) : undefined;
      setErro({ mensagem: r.mensagem, campo });
      if (campo) document.getElementById(`categoria-${campo}`)?.focus();
      return;
    }
    toast.success(categoria ? "Categoria salva" : `Categoria ${campos.nome.trim()} criada`);
    aoSalvar();
  };

  const camposDoFormulario = (
    <>
      {erro && !erro.campo ? (
        <Alerta tipo="erro" titulo="Não foi possível salvar">
          {erro.mensagem}
        </Alerta>
      ) : null}

      <Campo
        id="categoria-nome"
        rotulo="Nome *"
        value={campos.nome}
        maxLength={NOME_MAX}
        autoComplete="off"
        placeholder="Ex.: Saúde e segurança"
        erro={erroNo("nome")}
        onChange={(e) => setCampos((c) => ({ ...c, nome: e.target.value }))}
      />

      <fieldset className="flex flex-col gap-2" aria-describedby={erroNo("escopos") ? "categoria-escopos-mensagem" : undefined}>
        <legend className="mb-2 texto-corpo-destaque text-texto-primario">Onde aparece *</legend>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {ESCOPOS.map((escopo, i) => {
            const marcado = campos.escopos.includes(escopo);
            return (
              <label
                key={escopo}
                className={cn(
                  "flex min-h-[60px] cursor-pointer items-start gap-3 rounded-[14px] border px-4 py-3",
                  marcado ? "border-destaque-azul bg-destaque-azul-suave" : "border-borda-forte bg-fundo-superficie",
                )}
              >
                <Checkbox
                  id={i === 0 ? "categoria-escopos" : undefined}
                  checked={marcado}
                  aria-invalid={erroNo("escopos") ? true : undefined}
                  onCheckedChange={(v) => marcar(escopo, v === true)}
                  className="mt-0.5"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="texto-corpo-destaque text-texto-primario">{LUGARES[escopo].nome}</span>
                  <span className="texto-pequeno text-texto-secundario">{LUGARES[escopo].ajuda}</span>
                </span>
              </label>
            );
          })}
        </div>
        {erroNo("escopos") ? (
          <p id="categoria-escopos-mensagem" className="texto-pequeno text-status-perigo-texto">
            {erroNo("escopos")}
          </p>
        ) : null}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 texto-corpo-destaque text-texto-primario">Cor da etiqueta</legend>
        <RadioGroupPrimitive.Root
          id="categoria-cor"
          value={campos.cor}
          onValueChange={(v) => setCampos((c) => ({ ...c, cor: v as CorDaCategoria }))}
          className="flex flex-wrap gap-3"
        >
          {CORES_DA_CATEGORIA.map((cor) => (
            <RadioGroupPrimitive.Item
              key={cor}
              value={cor}
              aria-label={NOME_DA_COR[cor]}
              className="alvo-toque group flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              <SeloCategoria
                nome=""
                cor={cor}
                className="flex size-9 items-center justify-center border border-borda-forte p-0 ring-offset-2 ring-offset-fundo-superficie group-data-[state=checked]:ring-2 group-data-[state=checked]:ring-destaque-azul"
              />
            </RadioGroupPrimitive.Item>
          ))}
        </RadioGroupPrimitive.Root>
        <p className="flex items-center gap-2 texto-pequeno text-texto-secundario">
          Prévia: <SeloCategoria nome={campos.nome.trim() || "Nome da categoria"} cor={campos.cor} />
        </p>
      </fieldset>
    </>
  );

  const botoes = (
    <>
      <Button type="button" variant="secundario" disabled={gravando} onClick={aoCancelar} className="flex-1 sm:flex-none">
        Cancelar
      </Button>
      <Button type="submit" disabled={gravando} className="flex-1 sm:flex-none">
        {gravando ? "Salvando…" : categoria ? "Salvar categoria" : "Criar categoria"}
      </Button>
    </>
  );

  if (grande) {
    return (
      <form onSubmit={salvar} noValidate className="flex min-h-0 flex-col">
        <DialogBody>{camposDoFormulario}</DialogBody>
        <DialogFooter>{botoes}</DialogFooter>
      </form>
    );
  }
  return (
    <form onSubmit={salvar} noValidate className="flex min-h-0 flex-col">
      <DrawerBody className="gap-[18px] px-5 pt-2">{camposDoFormulario}</DrawerBody>
      <div className="flex gap-3 border-t border-borda-padrao px-5 py-3">{botoes}</div>
    </form>
  );
}
