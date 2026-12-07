"use client";

import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { useTelaGrande } from "@/components/painel/use-tela-grande";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Drawer, DrawerBody, DrawerContent, DrawerHeader } from "@/components/ui/drawer";
import { Skeleton } from "@/components/ui/skeleton";
import type { DetalheDoRegistro, FiltrosDaAtividade } from "@/lib/atividade/consulta";
import { fraseDoRegistro, nomeDaArea, paresDoDetalhe } from "@/lib/atividade/textos";
import { dataNaBahia, horaComSegundosNaBahia } from "@/lib/datas";
import { NOME_DO_PERFIL } from "@/lib/permissoes";
import { cn } from "@/lib/utils";

import { acaoRegistro } from "./acoes";

type Carregado = { registro: DetalheDoRegistro | null; erro: string | null };

/** A pessoa atendida do registro, para o “Ver registros desta pessoa” (só a quem vê atendimento). */
function pessoaAtendidaDo(registro: DetalheDoRegistro): string | null {
  if (registro.alvoTipo === "pessoa_atendida") return registro.alvoId;
  return typeof registro.detalhe.pessoa_atendida_id === "string" ? registro.detalhe.pessoa_atendida_id : null;
}

/**
 * O detalhe de um registro (E73; “Detalhes do registro” do Figma 116:3074), só leitura (RN18). O servidor lê de
 * novo e responde como inexistente o que é de uma área que a pessoa não vê. “Abrir” só aparece se a pessoa pode
 * ver o item. No computador, à direita; abaixo de lg, a folha de baixo (E50). Ao fechar, o foco volta ao registro.
 */
export function DetalheRegistro({
  id,
  origem,
  podeVerPessoa,
  endereco,
  aoFechar,
}: {
  id: string;
  origem: React.RefObject<HTMLElement | null>;
  podeVerPessoa: boolean;
  endereco: (mudanca: Partial<FiltrosDaAtividade>) => string;
  aoFechar: () => void;
}) {
  const grande = useTelaGrande();
  const [aberto, setAberto] = React.useState(true);
  const [carregado, setCarregado] = React.useState<Carregado | null>(null);

  React.useEffect(() => {
    let valido = true;
    void acaoRegistro(id)
      .catch(() => SEM_CONEXAO)
      .then((resposta) => {
        if (valido) setCarregado(resposta.tipo === "erro" ? { registro: null, erro: resposta.mensagem } : { registro: resposta.registro, erro: null });
      });
    return () => {
      valido = false;
    };
  }, [id]);

  const mudar = (abrir: boolean) => {
    setAberto(abrir);
    if (!abrir) aoFechar();
  };
  const devolverFoco = (e: Event) => {
    if (origem.current?.isConnected) {
      e.preventDefault();
      origem.current.focus();
    }
  };

  const registro = carregado?.registro ?? null;
  const atendida = registro && podeVerPessoa ? pessoaAtendidaDo(registro) : null;
  const corpo = <Conteudo carregado={carregado} />;
  const botoes = (
    <>
      {registro?.abrir ? (
        <Button asChild variant="secundario" className="min-h-11 flex-1 sm:flex-none">
          <Link href={registro.abrir}>Abrir</Link>
        </Button>
      ) : null}
      {atendida ? (
        <Button asChild variant="secundario" className="min-h-11 flex-1 sm:flex-none">
          <Link href={endereco({ atendida })} scroll={false} onClick={() => mudar(false)}>
            Ver registros desta pessoa
          </Link>
        </Button>
      ) : null}
      <Button variant="secundario" onClick={() => mudar(false)} className="min-h-11 flex-1 sm:flex-none">
        Fechar
      </Button>
    </>
  );

  if (grande) {
    return (
      <Dialog open={aberto} onOpenChange={mudar}>
        <DialogContent
          onCloseAutoFocus={devolverFoco}
          className={cn(
            "top-0 right-0 left-auto h-dvh max-h-dvh w-full max-w-[480px] translate-x-0 translate-y-0 rounded-none border-y-0 border-r-0",
            "data-[state=closed]:zoom-out-100 data-[state=closed]:slide-out-to-right data-[state=open]:zoom-in-100 data-[state=open]:slide-in-from-right motion-reduce:animate-none",
          )}
        >
          <DialogHeader titulo="Detalhes do registro" descricao="Registro automático. Não pode ser editado nem apagado." />
          <DialogBody className="flex-1">{corpo}</DialogBody>
          <DialogFooter className="flex-wrap">{botoes}</DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open={aberto} onOpenChange={mudar} onClose={() => origem.current?.focus()}>
      <DrawerContent>
        <DrawerHeader titulo="Detalhes do registro" descricao="Registro automático. Não pode ser editado nem apagado." />
        <DrawerBody className="gap-[18px] px-5 pt-2">{corpo}</DrawerBody>
        <div className="flex flex-wrap gap-3 border-t border-borda-padrao px-5 py-3">{botoes}</div>
      </DrawerContent>
    </Drawer>
  );
}

function Conteudo({ carregado }: { carregado: Carregado | null }) {
  if (!carregado) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Carregando o registro">
        <Skeleton className="h-12 rounded-[14px]" />
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-6" />
        ))}
      </div>
    );
  }
  if (carregado.erro) return <Alerta tipo="erro" titulo={carregado.erro} />;
  const registro = carregado.registro;
  if (!registro) return <Alerta tipo="aviso" titulo="Este registro não existe ou não está disponível para você." />;

  const linhas: { rotulo: string; valor: string }[] = [
    { rotulo: "Feito por", valor: registro.ator.perfil ? `${registro.ator.nome} · ${NOME_DO_PERFIL[registro.ator.perfil]}` : registro.ator.nome },
    { rotulo: "Quando", valor: `${dataNaBahia(new Date(registro.quando))} às ${horaComSegundosNaBahia(new Date(registro.quando))}` },
    { rotulo: "Área", valor: nomeDaArea(registro.area) },
    { rotulo: "Item", valor: registro.alvoRotulo },
    ...(registro.motivo ? [{ rotulo: "Motivo", valor: registro.motivo }] : []),
    ...paresDoDetalhe(registro.detalhe),
  ];

  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-start gap-2 rounded-[14px] bg-fundo-superficie-alt p-3 texto-corpo font-semibold break-words text-texto-primario">
        <span>
          {registro.ator.nome} {fraseDoRegistro(registro)}
        </span>
      </p>
      <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-status-neutro-fundo px-2.5 py-0.5 texto-etiqueta font-semibold text-texto-secundario uppercase">
        <ShieldCheck aria-hidden className="size-3.5" />
        Não editável
      </span>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-[120px_1fr]">
        {linhas.map((linha, i) => (
          <React.Fragment key={`${linha.rotulo}-${i}`}>
            <dt className="texto-pequeno text-texto-secundario">{linha.rotulo}</dt>
            <dd className="-mt-2 texto-corpo break-words text-texto-primario sm:mt-0">{linha.valor}</dd>
          </React.Fragment>
        ))}
      </dl>
    </div>
  );
}
