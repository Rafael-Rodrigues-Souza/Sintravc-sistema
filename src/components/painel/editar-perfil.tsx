"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { acaoRemoverFoto, acaoTrocarNome } from "@/app/painel/(painel)/acoes-do-perfil";
import { AvatarDaPessoa, type PessoaDaConta } from "@/components/painel/avatar-da-pessoa";
import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { useTelaGrande } from "@/components/painel/use-tela-grande";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogFooter } from "@/components/ui/alert-dialog";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Drawer, DrawerBody, DrawerContent, DrawerHeader } from "@/components/ui/drawer";
import { NOME_MAXIMO } from "@/lib/equipe/regras";
import { FOTO_TAMANHO_MAXIMO_MB } from "@/lib/perfil/limites";

/** Os formatos do celular e do computador. O iPhone também converte para JPG ao enviar. */
const FORMATOS_ACEITOS = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";
const TITULO = "Editar perfil";
const DESCRICAO = "A sua foto e o seu nome no painel.";

/** Editar perfil (US44, E78): foto e nome. No computador, janela; no celular, folha inferior (E50). */
export function EditarPerfil({ pessoa, aberto, aoMudar }: { pessoa: PessoaDaConta; aberto: boolean; aoMudar: (aberto: boolean) => void }) {
  const grande = useTelaGrande();
  // O Radix só devolve o foco ao DialogTrigger, e esta janela é aberta pelo menu.
  const voltarPara = React.useRef<Element | null>(null);
  // Um formulário novo a cada abertura: o nome volta ao que está salvo e os erros somem.
  const corpo = <Corpo key={String(aberto)} pessoa={pessoa} grande={grande} aoFechar={() => aoMudar(false)} />;

  if (grande) {
    return (
      <Dialog open={aberto} onOpenChange={aoMudar}>
        <DialogContent
          className="max-w-[480px]"
          onOpenAutoFocus={() => (voltarPara.current = document.activeElement)}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (voltarPara.current instanceof HTMLElement) voltarPara.current.focus();
          }}
        >
          <DialogHeader titulo={TITULO} descricao={DESCRICAO} />
          {corpo}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open={aberto} onOpenChange={aoMudar} repositionInputs={false}>
      <DrawerContent>
        <DrawerHeader titulo={TITULO} descricao={DESCRICAO} />
        {corpo}
      </DrawerContent>
    </Drawer>
  );
}

type Erro = { mensagem: string; campo?: "nome" | "foto" | "geral" };

function Corpo({ pessoa, grande, aoFechar }: { pessoa: PessoaDaConta; grande: boolean; aoFechar: () => void }) {
  const router = useRouter();
  const arquivo = React.useRef<HTMLInputElement>(null);
  const [nome, setNome] = React.useState(pessoa.nome);
  // A foto nova aparece na hora; a do layout chega com o router.refresh().
  const [foto, setFoto] = React.useState(pessoa.foto);
  const [erro, setErro] = React.useState<Erro | null>(null);
  const [ocupado, setOcupado] = React.useState<"enviando" | "removendo" | "salvando" | null>(null);
  const [confirmarRemover, setConfirmarRemover] = React.useState(false);

  const enviar = async (escolhido: File | undefined) => {
    if (!escolhido) return;
    setErro(null);
    setOcupado("enviando");
    const corpo = new FormData();
    corpo.set("arquivo", escolhido);
    const resposta = await fetch("/api/equipe/foto", { method: "POST", body: corpo }).catch(() => null);
    const dados = (await resposta?.json().catch(() => null)) as { foto?: string; erro?: string } | null;
    setOcupado(null);
    if (arquivo.current) arquivo.current.value = "";
    if (!resposta?.ok || !dados?.foto) {
      setErro({ mensagem: dados?.erro ?? SEM_CONEXAO.mensagem, campo: "foto" });
      return;
    }
    setFoto(dados.foto);
    toast.success("Foto atualizada");
    router.refresh();
  };

  const remover = async () => {
    setErro(null);
    setOcupado("removendo");
    const r = await acaoRemoverFoto().catch(() => ({ ok: false as const, erro: SEM_CONEXAO.mensagem }));
    setOcupado(null);
    setConfirmarRemover(false);
    if (!r.ok) {
      setErro({ mensagem: r.erro, campo: "foto" });
      return;
    }
    setFoto(null);
    toast.success("Foto removida");
    router.refresh();
  };

  const salvarNome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) {
      setErro({ mensagem: "Informe o seu nome.", campo: "nome" });
      document.getElementById("perfil-nome")?.focus();
      return;
    }
    setErro(null);
    setOcupado("salvando");
    const r = await acaoTrocarNome(nome).catch(() => ({ ok: false as const, erro: SEM_CONEXAO.mensagem, campo: undefined }));
    setOcupado(null);
    if (!r.ok) {
      setErro({ mensagem: r.erro, campo: r.campo });
      if (r.campo === "nome") document.getElementById("perfil-nome")?.focus();
      return;
    }
    toast.success("Nome salvo");
    router.refresh();
    aoFechar();
  };

  const campos = (
    <>
      {erro && erro.campo !== "nome" ? (
        <Alerta tipo="erro" titulo={erro.campo === "foto" ? "Não foi possível mudar a foto" : "Não foi possível salvar"}>
          {erro.mensagem}
        </Alerta>
      ) : null}

      <section aria-labelledby="perfil-foto-titulo" className="flex items-center gap-4">
        <AvatarDaPessoa pessoa={{ nome: pessoa.nome, foto }} tamanho="grande" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h3 id="perfil-foto-titulo" className="texto-corpo-destaque text-texto-primario">
            Foto
          </h3>
          <div className="flex flex-wrap gap-2">
            <Button carregando={ocupado === "enviando"} type="button" variant="secundario" size="pequeno" disabled={ocupado !== null} onClick={() => arquivo.current?.click()}>
              {ocupado === "enviando" ? "Enviando…" : foto ? "Trocar foto" : "Enviar foto"}
            </Button>
            {foto ? (
              <Button type="button" variant="secundario" size="pequeno" disabled={ocupado !== null} onClick={() => setConfirmarRemover(true)}>
                Remover foto
              </Button>
            ) : null}
          </div>
          <p className="texto-pequeno text-texto-terciario">JPG, PNG, WebP ou HEIC, até {FOTO_TAMANHO_MAXIMO_MB} MB. A foto fica quadrada e só você a vê.</p>
          <input
            ref={arquivo}
            type="file"
            accept={FORMATOS_ACEITOS}
            hidden
            data-testid="perfil-foto-arquivo"
            onChange={(e) => void enviar(e.target.files?.[0])}
          />
        </div>
      </section>

      <Campo
        id="perfil-nome"
        rotulo="Nome"
        value={nome}
        maxLength={NOME_MAXIMO}
        autoComplete="name"
        erro={erro?.campo === "nome" ? erro.mensagem : undefined}
        onChange={(e) => setNome(e.target.value)}
      />

      <AlertDialog open={confirmarRemover} onOpenChange={(aberta) => !aberta && ocupado === null && setConfirmarRemover(false)}>
        <AlertDialogContent
          icone="/painel/icone-lixeira.svg"
          tom="perigo"
          titulo="Remover a sua foto?"
          descricao="A foto é apagada e voltam as suas iniciais. Você pode enviar outra quando quiser."
        >
          <AlertDialogFooter>
            <AlertDialogCancel asChild>
              <Button variant="secundario" size="pequeno" disabled={ocupado !== null}>
                Cancelar
              </Button>
            </AlertDialogCancel>
            <Button carregando={ocupado === "removendo"} variant="perigo" size="pequeno" disabled={ocupado !== null} onClick={() => void remover()}>
              {ocupado === "removendo" ? "Removendo…" : "Remover foto"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  const botoes = (
    <>
      {/* No computador, a janela já tem o X “Fechar” no topo; a folha do celular não tem. */}
      {grande ? null : (
        <Button type="button" variant="secundario" disabled={ocupado === "salvando"} onClick={aoFechar} className="flex-1 sm:flex-none">
          Fechar
        </Button>
      )}
      <Button carregando={ocupado === "salvando"} type="submit" disabled={ocupado !== null} className="flex-1 sm:flex-none">
        {ocupado === "salvando" ? "Salvando…" : "Salvar nome"}
      </Button>
    </>
  );

  if (grande) {
    return (
      <form onSubmit={salvarNome} noValidate className="flex min-h-0 flex-col">
        <DialogBody>{campos}</DialogBody>
        <DialogFooter>{botoes}</DialogFooter>
      </form>
    );
  }
  return (
    <form onSubmit={salvarNome} noValidate className="flex min-h-0 flex-col">
      <DrawerBody className="gap-[18px] px-5 pt-2">{campos}</DrawerBody>
      <div className="flex gap-3 border-t border-borda-padrao px-5 py-3">{botoes}</div>
    </form>
  );
}
