"use client";

import { CalendarDays, ImageIcon, MapPin } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { useTelaGrande } from "@/components/painel/use-tela-grande";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Drawer, DrawerBody, DrawerContent, DrawerHeader } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import {
  botaoPrincipal,
  conferirCampos,
  diaEmTexto,
  ENDERECO_MAX,
  inicioDoDia,
  NOME_DO_PUBLICO,
  NOME_MAX,
  PUBLICOS,
  type CampoDoParceiro,
  type CamposParceiro,
  type ModoDeSalvar,
  type Situacao,
} from "@/lib/parceiros/regras";
import { cn } from "@/lib/utils";

import { SeletorDeMidia } from "../conteudos/noticia/seletor-midia";
import { acaoSalvarParceiro } from "./acoes";

export type ParceiroNoFormulario = {
  id: string;
  situacao: Situacao;
  logo: { id: string; url: string; nome: string; alt: string } | null;
  campos: CamposParceiro;
};

export type LimitesDoFormulario = {
  textos: { descricaoMax: number; comoUsarMax: number };
  logo: { tamanhoMaximoBytes: number; mensagemDeTamanho: string };
};

const camposVazios = (): CamposParceiro => ({
  nome: "",
  descricao: "",
  logoMidiaId: "",
  categoriaId: "",
  desconto: "",
  descontoNaoDivulgado: false,
  comoUsar: "",
  publico: "associado",
  comecaEm: "",
  validoAte: "",
  enderecoOuSite: "",
});

const CLASSE_DO_SELETOR =
  "h-[52px] w-full rounded-[14px] border border-borda-forte bg-fundo-superficie px-4 texto-corpo text-texto-primario outline-none focus-visible:border-destaque-azul focus-visible:ring-[4px] focus-visible:ring-destaque-azul/15 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destaque-vermelho";

/**
 * Novo parceiro e edição (RF47, E12, E64; Figma 167:18087). O logo vem da Mídia (até 2 MB, R7).
 * “Começa em” no futuro deixa Agendado; “Válido até” vazio = sem prazo. Abaixo de lg, folha inferior (E50).
 */
export function FormularioParceiro({
  aberto,
  aoMudar,
  inicial,
  categorias,
  limites,
  aoSalvar,
}: {
  aberto: boolean;
  aoMudar: (aberto: boolean) => void;
  inicial: ParceiroNoFormulario | null;
  categorias: { id: string; nome: string }[];
  limites: LimitesDoFormulario;
  aoSalvar: () => void;
}) {
  const grande = useTelaGrande();
  const situacao = inicial?.situacao ?? "rascunho";
  const titulo = !inicial ? "Novo parceiro" : situacao === "rascunho" ? "Editar rascunho" : "Editar parceiro";
  const descricao =
    situacao === "no_site" ? "Este parceiro está no site. As mudanças aparecem na hora." : "Os dados aparecem no card do parceiro na página Benefícios.";

  const corpo = (
    <Corpo
      key={inicial?.id ?? `novo-${aberto}`}
      inicial={inicial}
      categorias={categorias}
      limites={limites}
      grande={grande}
      aoSalvar={aoSalvar}
      aoCancelar={() => aoMudar(false)}
    />
  );

  if (grande) {
    return (
      <Dialog open={aberto} onOpenChange={aoMudar}>
        <DialogContent className="max-w-[620px]">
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
  inicial,
  categorias,
  limites,
  grande,
  aoSalvar,
  aoCancelar,
}: {
  inicial: ParceiroNoFormulario | null;
  categorias: { id: string; nome: string }[];
  limites: LimitesDoFormulario;
  grande: boolean;
  aoSalvar: () => void;
  aoCancelar: () => void;
}) {
  const situacao = inicial?.situacao ?? "rascunho";
  const [campos, setCampos] = React.useState<CamposParceiro>(inicial?.campos ?? camposVazios());
  const mudar = (mudanca: Partial<CamposParceiro>) => setCampos((atuais) => ({ ...atuais, ...mudanca }));
  const [logo, setLogo] = React.useState(inicial?.logo ?? null);
  const [seletor, setSeletor] = React.useState(false);
  const [erro, setErro] = React.useState<{ mensagem: string; campo?: CampoDoParceiro } | null>(null);
  const [gravando, setGravando] = React.useState<ModoDeSalvar | null>(null);
  // A hora em que o formulário abriu decide entre “Agendar” e “Publicar”.
  const [abertoEm] = React.useState(() => new Date());

  const erroNo = (campo: CampoDoParceiro) => (erro?.campo === campo ? erro.mensagem : undefined);
  const comeco = campos.comecaEm ? inicioDoDia(campos.comecaEm) : null;
  const rotuloPrincipal = botaoPrincipal(situacao, comeco, abertoEm);
  const vaiAgendar = rotuloPrincipal === "Agendar parceiro";

  const salvar = async (modo: ModoDeSalvar) => {
    const conferido = conferirCampos(campos, modo, limites.textos, new Date());
    if (!conferido.ok) {
      setErro({ mensagem: conferido.mensagem, campo: conferido.campo });
      document.getElementById(`parceiro-${conferido.campo}`)?.focus();
      return;
    }
    setGravando(modo);
    setErro(null);
    const r = await acaoSalvarParceiro({ id: inicial?.id, modo, campos }).catch(() => SEM_CONEXAO);
    setGravando(null);
    if (r.tipo === "erro") {
      const campo = "campo" in r ? (r.campo as CampoDoParceiro | undefined) : undefined;
      setErro({ mensagem: r.mensagem, campo });
      if (campo) document.getElementById(`parceiro-${campo}`)?.focus();
      return;
    }
    toast.success(
      r.situacao === "no_site"
        ? situacao === "no_site"
          ? "Parceiro atualizado no site"
          : "Parceiro publicado: já está na página Benefícios"
        : r.situacao === "agendado"
          ? `Parceiro agendado: entra no site em ${diaEmTexto(campos.comecaEm)}`
          : "Rascunho salvo",
    );
    aoSalvar();
  };

  const ajuda = (campo: CampoDoParceiro, texto: string) => (
    <p id={`parceiro-${campo}-ajuda`} className={cn("texto-pequeno", erroNo(campo) ? "text-status-perigo-texto" : "text-texto-secundario")}>
      {erroNo(campo) ?? texto}
    </p>
  );
  const contador = (valor: string, maximo: number) => (
    <span aria-hidden className={cn("texto-pequeno", valor.length >= maximo ? "text-status-perigo-texto" : "text-texto-terciario")}>
      {valor.length}/{maximo}
    </span>
  );

  const camposDoFormulario = (
    <>
      {erro && !erro.campo ? (
        <Alerta tipo="erro" titulo="Não foi possível salvar">
          {erro.mensagem}
        </Alerta>
      ) : null}

      <div
        className={cn(
          "flex items-center gap-4 rounded-[16px] border border-dashed p-4",
          erroNo("logo") ? "border-destaque-vermelho" : "border-borda-forte bg-fundo-superficie-alt",
        )}
      >
        <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-borda-padrao bg-fundo-superficie">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- prévia do logo escolhido na Mídia
            <img src={logo.url} alt="" className="size-full object-contain p-1" />
          ) : (
            <ImageIcon aria-hidden className="size-6 text-texto-terciario" />
          )}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p id="parceiro-logo-rotulo" className="texto-corpo-destaque text-texto-primario">
            Logo da empresa *
          </p>
          <p id="parceiro-logo-ajuda" className={cn("texto-pequeno", erroNo("logo") ? "text-status-perigo-texto" : "text-texto-secundario")}>
            {erroNo("logo") ??
              (logo
                ? `${logo.nome} · no site, o texto alternativo é “Logo de ${campos.nome.trim() || "<nome>"}”.`
                : "PNG, JPG ou WebP, até 2 MB. Fotos de celular (HEIC) são convertidas sozinhas.")}
          </p>
          <Button
            id="parceiro-logo"
            type="button"
            variant="secundario"
            size="pequeno"
            className="self-start"
            aria-describedby="parceiro-logo-rotulo parceiro-logo-ajuda"
            onClick={() => setSeletor(true)}
          >
            <ImageIcon aria-hidden />
            {logo ? "Trocar arquivo" : "Escolher logo"}
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor="parceiro-nome">Nome da empresa *</Label>
          {contador(campos.nome, NOME_MAX)}
        </div>
        <Input
          id="parceiro-nome"
          value={campos.nome}
          maxLength={NOME_MAX}
          autoComplete="off"
          aria-invalid={erroNo("nome") ? true : undefined}
          aria-describedby={erroNo("nome") ? "parceiro-nome-ajuda" : undefined}
          onChange={(e) => mudar({ nome: e.target.value })}
        />
        {erroNo("nome") ? ajuda("nome", "") : null}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor="parceiro-descricao">Descrição curta</Label>
          {contador(campos.descricao, limites.textos.descricaoMax)}
        </div>
        <Input
          id="parceiro-descricao"
          value={campos.descricao}
          maxLength={limites.textos.descricaoMax}
          placeholder="Ex.: Desconto em medicamentos"
          aria-invalid={erroNo("descricao") ? true : undefined}
          aria-describedby="parceiro-descricao-ajuda"
          onChange={(e) => mudar({ descricao: e.target.value })}
        />
        {ajuda("descricao", "Aparece embaixo do nome, no card do site.")}
      </div>

      <div className="grid gap-[18px] sm:grid-cols-[minmax(0,1fr)_140px] sm:gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="parceiro-categoria">Categoria *</Label>
          <select
            id="parceiro-categoria"
            value={campos.categoriaId}
            disabled={categorias.length === 0}
            aria-invalid={erroNo("categoria") ? true : undefined}
            aria-describedby="parceiro-categoria-ajuda"
            onChange={(e) => mudar({ categoriaId: e.target.value })}
            className={CLASSE_DO_SELETOR}
          >
            <option value="">{categorias.length === 0 ? "Nenhuma categoria cadastrada" : "Escolha a categoria"}</option>
            {categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
          {ajuda(
            "categoria",
            categorias.length === 0 ? "Crie as categorias em Configurações › Categorias, com “Benefícios”." : "Filtra os parceiros na página do site.",
          )}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="parceiro-desconto">Desconto *</Label>
          <div className="relative">
            <Input
              id="parceiro-desconto"
              inputMode="numeric"
              className="pr-9"
              value={campos.descontoNaoDivulgado ? "" : campos.desconto}
              disabled={campos.descontoNaoDivulgado}
              aria-invalid={erroNo("desconto") ? true : undefined}
              aria-describedby="parceiro-desconto-ajuda"
              onChange={(e) => mudar({ desconto: e.target.value.replace(/\D/g, "").slice(0, 3) })}
            />
            <span aria-hidden className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 texto-corpo text-texto-secundario">
              %
            </span>
          </div>
          {ajuda(
            "desconto",
            campos.descontoNaoDivulgado ? "O site mostra “Desconto exclusivo”, sem o valor." : "Use 0 a 100.",
          )}
          {/* A empresa que não deixa divulgar o valor (E64): o rótulo inteiro é a área de toque. */}
          <label htmlFor="parceiro-desconto-nao-divulgado" className="flex min-h-11 cursor-pointer items-center gap-2.5 texto-pequeno text-texto-primario">
            <Checkbox
              id="parceiro-desconto-nao-divulgado"
              checked={campos.descontoNaoDivulgado}
              onCheckedChange={(v) => mudar({ descontoNaoDivulgado: v === true })}
            />
            Não divulgar o valor
          </label>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor="parceiro-comoUsar">Como usar</Label>
          {contador(campos.comoUsar, limites.textos.comoUsarMax)}
        </div>
        <Textarea
          id="parceiro-comoUsar"
          rows={2}
          maxLength={limites.textos.comoUsarMax}
          className="min-h-[72px]"
          placeholder="Ex.: Apresente o passe físico no caixa."
          value={campos.comoUsar}
          aria-invalid={erroNo("comoUsar") ? true : undefined}
          aria-describedby="parceiro-comoUsar-ajuda"
          onChange={(e) => mudar({ comoUsar: e.target.value })}
        />
        {ajuda("comoUsar", "Agendamento, documento necessário, local.")}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 texto-corpo-destaque text-texto-primario">Quem pode usar *</legend>
        <RadioGroup
          id="parceiro-publico"
          value={campos.publico}
          onValueChange={(v) => mudar({ publico: v })}
          className="grid gap-2.5 sm:grid-cols-2"
        >
          {PUBLICOS.map((p) => (
            <label
              key={p}
              className={cn(
                "flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[14px] border px-4 py-3 texto-corpo text-texto-primario",
                campos.publico === p ? "border-destaque-azul bg-destaque-azul-suave" : "border-borda-forte bg-fundo-superficie",
              )}
            >
              <RadioGroupItem value={p} />
              {NOME_DO_PUBLICO[p]}
            </label>
          ))}
        </RadioGroup>
      </fieldset>

      <div className="grid gap-[18px] sm:grid-cols-2 sm:gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="parceiro-comecaEm">Começa em (opcional)</Label>
          <div className="relative">
            <CalendarDays aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-texto-terciario" />
            <Input
              id="parceiro-comecaEm"
              type="date"
              className="pl-10"
              value={campos.comecaEm}
              aria-invalid={erroNo("comecaEm") ? true : undefined}
              aria-describedby="parceiro-comecaEm-ajuda"
              onChange={(e) => mudar({ comecaEm: e.target.value })}
            />
          </div>
          {ajuda("comecaEm", vaiAgendar ? "Entra no site sozinho nesse dia, às 00h00." : "Em branco = já vale ao publicar.")}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="parceiro-validoAte">Válido até</Label>
          <div className="relative">
            <CalendarDays aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-texto-terciario" />
            <Input
              id="parceiro-validoAte"
              type="date"
              className="pl-10"
              value={campos.validoAte}
              aria-invalid={erroNo("validoAte") ? true : undefined}
              aria-describedby="parceiro-validoAte-ajuda"
              onChange={(e) => mudar({ validoAte: e.target.value })}
            />
          </div>
          {ajuda("validoAte", "Em branco = sem prazo. Depois desse dia, sai do site.")}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="parceiro-enderecoOuSite">Endereço ou site</Label>
        <div className="relative">
          <MapPin aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-texto-terciario" />
          <Input
            id="parceiro-enderecoOuSite"
            className="pl-10"
            maxLength={ENDERECO_MAX}
            placeholder="Rua, número – bairro, ou https://…"
            value={campos.enderecoOuSite}
            aria-invalid={erroNo("enderecoOuSite") ? true : undefined}
            aria-describedby="parceiro-enderecoOuSite-ajuda"
            onChange={(e) => mudar({ enderecoOuSite: e.target.value })}
          />
        </div>
        {ajuda("enderecoOuSite", "Um site começando com https:// vira link no card.")}
      </div>

      <SeletorDeMidia
        aberto={seletor}
        aoMudarAberto={setSeletor}
        so="imagens"
        titulo="Logo da empresa"
        descricao="Escolha uma imagem da Mídia ou envie uma nova, de até 2 MB. Prefira fundo transparente."
        limites={limites.logo}
        aoEscolher={(arquivo) => {
          setLogo({ id: arquivo.id, url: arquivo.url, nome: arquivo.nomeArquivo, alt: arquivo.alt });
          mudar({ logoMidiaId: arquivo.id });
          if (erro?.campo === "logo") setErro(null);
        }}
      />
    </>
  );

  const botoes = (
    <>
      {situacao === "rascunho" || situacao === "agendado" ? (
        <Button carregando={gravando === "rascunho"} type="button" variant="secundario" disabled={!!gravando} onClick={() => salvar("rascunho")} className="flex-1 sm:flex-none">
          {gravando === "rascunho" ? "Salvando…" : grande ? "Salvar rascunho" : "Rascunho"}
        </Button>
      ) : (
        <Button type="button" variant="secundario" disabled={!!gravando} onClick={aoCancelar} className="flex-1 sm:flex-none">
          Cancelar
        </Button>
      )}
      <Button carregando={gravando === "publicar"} type="submit" disabled={!!gravando} className="flex-1 sm:flex-none">
        {vaiAgendar ? <CalendarDays aria-hidden /> : null}
        {gravando === "publicar" ? "Salvando…" : grande ? rotuloPrincipal : rotuloPrincipal.replace(" parceiro", "")}
      </Button>
    </>
  );

  const aoEnviar = (e: React.FormEvent) => {
    e.preventDefault();
    void salvar("publicar");
  };

  if (grande) {
    return (
      <form onSubmit={aoEnviar} noValidate className="flex min-h-0 flex-col">
        <DialogBody>{camposDoFormulario}</DialogBody>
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
