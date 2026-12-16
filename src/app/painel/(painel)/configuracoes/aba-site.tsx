"use client";

import { ArrowDown, ArrowUp, Info, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { SEM_CONEXAO } from "@/components/painel/sem-conexao";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ConfigSiteEditavel } from "@/lib/config-site/gravar";
import { formatarTelefone, formatarWhatsApp } from "@/lib/config-site/links";
import { cn } from "@/lib/utils";

import { acaoGravarConfigSite } from "./acoes";

type Rede = keyof ConfigSiteEditavel["redes"];
type Contador = keyof ConfigSiteEditavel["contadores"];
type Marco = ConfigSiteEditavel["historia"]["marcos"][number] & { chave: string };

/** O formulário guarda texto; ao salvar, vira o formato da ConfigSite. */
type Formulario = Omit<ConfigSiteEditavel, "redes" | "contadores" | "historia"> & {
  redes: Record<Rede, string>;
  contadores: Record<Contador, string>;
  marcos: Marco[];
};

const REDES: { rede: Rede; nome: string; exemplo: string; contador?: Contador; rotuloDoContador?: string }[] = [
  { rede: "instagram", nome: "Instagram", exemplo: "https://instagram.com/sintravc", contador: "instagram", rotuloDoContador: "Seguidores no Instagram" },
  { rede: "facebook", nome: "Facebook", exemplo: "https://facebook.com/sintravc" },
  { rede: "youtube", nome: "YouTube", exemplo: "https://youtube.com/@sintravc", contador: "youtube", rotuloDoContador: "Inscritos no YouTube" },
  { rede: "canalWhatsapp", nome: "Canal do WhatsApp", exemplo: "https://whatsapp.com/channel/…", contador: "canalWhatsapp", rotuloDoContador: "Pessoas no canal" },
];

const ID = (campo: string) => `site-${campo.replaceAll(".", "-")}`;
const soDigitos = (texto: string) => texto.replace(/\D/g, "");
const comHttps = (texto: string) => (!texto.trim() ? null : /^https?:\/\//i.test(texto.trim()) ? texto.trim() : `https://${texto.trim()}`);

function paraFormulario(c: ConfigSiteEditavel): Formulario {
  const { redes, contadores, historia, ...resto } = c;
  return {
    ...resto,
    contato: { ...c.contato, telefone: formatarTelefone(c.contato.telefone), whatsappRecepcao: formatarWhatsApp(c.contato.whatsappRecepcao) },
    redes: { instagram: redes.instagram ?? "", youtube: redes.youtube ?? "", facebook: redes.facebook ?? "", canalWhatsapp: redes.canalWhatsapp ?? "" },
    contadores: {
      instagram: contadores.instagram?.toString() ?? "",
      youtube: contadores.youtube?.toString() ?? "",
      canalWhatsapp: contadores.canalWhatsapp?.toString() ?? "",
    },
    marcos: historia.marcos.map((m) => ({ ...m, chave: m.id })),
  };
}

function paraGravar(f: Formulario): ConfigSiteEditavel {
  const { redes, contadores, marcos, ...resto } = f;
  const whatsapp = soDigitos(f.contato.whatsappRecepcao);
  return {
    ...resto,
    // O WhatsApp é digitado com o DDD; o wa.me pede o 55 do Brasil na frente.
    contato: { ...f.contato, telefone: soDigitos(f.contato.telefone), whatsappRecepcao: whatsapp.length <= 11 ? `55${whatsapp}` : whatsapp },
    redes: { instagram: comHttps(redes.instagram), youtube: comHttps(redes.youtube), facebook: comHttps(redes.facebook), canalWhatsapp: comHttps(redes.canalWhatsapp) },
    contadores: {
      instagram: contadores.instagram ? Number(soDigitos(contadores.instagram)) : null,
      youtube: contadores.youtube ? Number(soDigitos(contadores.youtube)) : null,
      canalWhatsapp: contadores.canalWhatsapp ? Number(soDigitos(contadores.canalWhatsapp)) : null,
    },
    historia: { marcos: marcos.map((m) => ({ id: m.id, ano: m.ano, titulo: m.titulo, resumo: m.resumo, texto: m.texto })) },
  };
}

/**
 * Configurações › Site (RF53, RN43, C15, E72; Figma 167:18333). Fonte única do contato, das redes,
 * da missão e da história do site. O site vê a mudança em até 1 minuto (RNF12).
 */
export function AbaSite({ inicial }: { inicial: ConfigSiteEditavel }) {
  const router = useRouter();
  const [f, setF] = React.useState(() => paraFormulario(inicial));
  const [erro, setErro] = React.useState<{ mensagem: string; campo?: string } | null>(null);
  const [gravando, setGravando] = React.useState(false);
  const erroNo = (campo: string) => (erro?.campo === campo ? erro.mensagem : undefined);

  const contato = (campo: keyof Formulario["contato"], valor: string) => setF((x) => ({ ...x, contato: { ...x.contato, [campo]: valor } }));
  const marco = (i: number, mudanca: Partial<Marco>) => setF((x) => ({ ...x, marcos: x.marcos.map((m, j) => (j === i ? { ...m, ...mudanca } : m)) }));
  const moverMarco = (i: number, para: number) =>
    setF((x) => {
      const marcos = [...x.marcos];
      [marcos[i], marcos[para]] = [marcos[para]!, marcos[i]!];
      return { ...x, marcos };
    });

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setGravando(true);
    setErro(null);
    const r = await acaoGravarConfigSite(paraGravar(f)).catch(() => SEM_CONEXAO);
    setGravando(false);
    if (r.tipo === "erro") {
      const campo = "campo" in r ? r.campo : undefined;
      setErro({ mensagem: r.mensagem, campo });
      if (campo) document.getElementById(ID(campo))?.focus();
      return;
    }
    toast.success("Dados do site salvos. O site atualiza em até 1 minuto.");
    router.refresh();
  };

  const campoDeContato = (campo: keyof Formulario["contato"], rotulo: string, mais: Partial<React.ComponentProps<typeof Campo>> = {}) => (
    <Campo
      id={ID(`contato.${campo}`)}
      rotulo={rotulo}
      value={f.contato[campo]}
      erro={erroNo(`contato.${campo}`)}
      onChange={(e) => contato(campo, e.target.value)}
      {...mais}
    />
  );

  const areaDeTexto = (id: string, rotulo: string, valor: string, aoMudar: (v: string) => void, ajuda?: string, linhas = 3) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={ID(id)}>{rotulo}</Label>
      <Textarea
        id={ID(id)}
        rows={linhas}
        value={valor}
        aria-invalid={erroNo(id) ? true : undefined}
        aria-describedby={erroNo(id) || ajuda ? `${ID(id)}-mensagem` : undefined}
        onChange={(e) => aoMudar(e.target.value)}
      />
      {erroNo(id) || ajuda ? (
        <p id={`${ID(id)}-mensagem`} className={cn("texto-pequeno", erroNo(id) ? "text-status-perigo-texto" : "text-texto-terciario")}>
          {erroNo(id) ?? ajuda}
        </p>
      ) : null}
    </div>
  );

  const cartao = "flex min-w-0 flex-col gap-[18px] rounded-[20px] border border-borda-padrao bg-fundo-superficie p-5 lg:p-6";
  const cabecalho = (id: string, titulo: string, texto: string) => (
    <div className="flex flex-col gap-1">
      <h2 id={id} className="texto-titulo-card text-texto-primario">
        {titulo}
      </h2>
      <p className="texto-pequeno text-texto-secundario">{texto}</p>
    </div>
  );

  return (
    <form onSubmit={salvar} noValidate className="flex flex-col gap-5">
      {erro ? (
        <Alerta tipo="erro" titulo="Não foi possível salvar">
          {erro.mensagem}
        </Alerta>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
          <section aria-labelledby="site-contato-titulo" className={cartao}>
            {cabecalho("site-contato-titulo", "Contato e atendimento", "Aparece na barra do topo, no rodapé e na página Contato.")}
            {campoDeContato("endereco", "Endereço *", { autoComplete: "street-address" })}
            <div className="grid gap-[18px] sm:grid-cols-2 sm:gap-3">
              {campoDeContato("cidade", "Cidade *")}
              {campoDeContato("cep", "CEP *", { inputMode: "numeric", placeholder: "00000-000" })}
            </div>
            <div className="grid gap-[18px] sm:grid-cols-2 sm:gap-3">
              {campoDeContato("telefone", "Telefone *", { inputMode: "tel", autoComplete: "tel", ajuda: "Com o DDD." })}
              {campoDeContato("whatsappRecepcao", "WhatsApp da recepção *", {
                inputMode: "tel",
                ajuda: "Com o DDD. Usado no “Filiar-se” e no botão do WhatsApp da página Contato.",
              })}
            </div>
            {campoDeContato("email", "E-mail oficial *", { type: "email", autoComplete: "email" })}
            {campoDeContato("horario", "Horário de atendimento *", { ajuda: "Do jeito que aparece no site. Ex.: Segunda a sexta, das 8h às 17h" })}
            {areaDeTexto(
              "mensagemFiliacao",
              "Mensagem pronta do Filiar-se *",
              f.mensagemFiliacao,
              (v) => setF((x) => ({ ...x, mensagemFiliacao: v })),
              "Já vem escrita quando a pessoa toca em “Filiar-se pelo WhatsApp”.",
              2,
            )}
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <section aria-labelledby="site-redes-titulo" className={cartao}>
            {cabecalho("site-redes-titulo", "Redes sociais", "Links da barra do topo, do rodapé e da página Contato. Rede sem link fica escondida.")}
            {REDES.map((r) => (
              <div key={r.rede} className="flex flex-col gap-3">
                <Campo
                  id={ID(`redes.${r.rede}`)}
                  rotulo={r.nome}
                  type="url"
                  inputMode="url"
                  placeholder={r.exemplo}
                  value={f.redes[r.rede]}
                  erro={erroNo(`redes.${r.rede}`)}
                  onChange={(e) => setF((x) => ({ ...x, redes: { ...x.redes, [r.rede]: e.target.value } }))}
                />
                {r.contador ? (
                  <Campo
                    id={ID(`contadores.${r.contador}`)}
                    rotulo={`${r.rotuloDoContador} (opcional)`}
                    inputMode="numeric"
                    value={f.contadores[r.contador]}
                    ajuda="Número digitado à mão. Vazio, a linha some do site."
                    erro={erroNo(`contadores.${r.contador}`)}
                    onChange={(e) => setF((x) => ({ ...x, contadores: { ...x.contadores, [r.contador!]: soDigitos(e.target.value) } }))}
                  />
                ) : null}
              </div>
            ))}
          </section>
        </div>
      </div>

      <section aria-labelledby="site-historia-titulo" className={cartao}>
        {cabecalho("site-historia-titulo", "Instituição e história", "Textos da página Sindicato › Instituição.")}
        {areaDeTexto("missao", "Missão *", f.missao, (v) => setF((x) => ({ ...x, missao: v })))}

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 texto-corpo-destaque text-texto-primario">Linha do tempo da história *</legend>
          {erroNo("historia.marcos") ? (
            <p id={ID("historia.marcos")} tabIndex={-1} className="texto-pequeno text-status-perigo-texto">
              {erroNo("historia.marcos")}
            </p>
          ) : null}
          <ol className="flex flex-col gap-3">
            {f.marcos.map((m, i) => {
              const campo = (nome: "ano" | "titulo" | "resumo" | "texto") => `historia.marcos.${i}.${nome}`;
              const rotulo = m.titulo.trim() || `Marco ${i + 1}`;
              return (
                <li key={m.chave} data-testid="marco-da-historia" className="flex flex-col gap-3 rounded-[16px] border border-borda-padrao bg-fundo-superficie-alt p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="texto-corpo-destaque text-texto-primario">Marco {i + 1}</p>
                    <div className="flex gap-1">
                      <Button type="button" variant="secundario" size="icone" aria-label={`Subir ${rotulo}`} disabled={i === 0} onClick={() => moverMarco(i, i - 1)}>
                        <ArrowUp aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        variant="secundario"
                        size="icone"
                        aria-label={`Descer ${rotulo}`}
                        disabled={i === f.marcos.length - 1}
                        onClick={() => moverMarco(i, i + 1)}
                      >
                        <ArrowDown aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        variant="secundario"
                        size="icone"
                        aria-label={`Remover ${rotulo}`}
                        disabled={f.marcos.length === 1}
                        onClick={() => setF((x) => ({ ...x, marcos: x.marcos.filter((_, j) => j !== i) }))}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-[140px_minmax(0,1fr)]">
                    <Campo id={ID(campo("ano"))} rotulo="Ano *" value={m.ano} erro={erroNo(campo("ano"))} onChange={(e) => marco(i, { ano: e.target.value })} />
                    <Campo id={ID(campo("titulo"))} rotulo="Título *" value={m.titulo} erro={erroNo(campo("titulo"))} onChange={(e) => marco(i, { titulo: e.target.value })} />
                  </div>
                  {areaDeTexto(campo("resumo"), "Resumo (na linha do tempo) *", m.resumo, (v) => marco(i, { resumo: v }), undefined, 2)}
                  {areaDeTexto(campo("texto"), "Texto *", m.texto, (v) => marco(i, { texto: v }), undefined, 4)}
                </li>
              );
            })}
          </ol>
          <Button
            type="button"
            variant="secundario"
            size="pequeno"
            className="self-start"
            onClick={() => setF((x) => ({ ...x, marcos: [...x.marcos, { id: "", chave: crypto.randomUUID(), ano: "", titulo: "", resumo: "", texto: "" }] }))}
          >
            <Plus aria-hidden />
            Adicionar marco
          </Button>
        </fieldset>

        <p className="flex items-start gap-2 texto-pequeno text-texto-secundario">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          A Diretoria (nomes, cargos e fotos) não é editada pelo painel. Para mudar, fale com a equipe técnica.
        </p>
      </section>

      {/* Celular e tablet em pé (E50): o botão fica numa barra fixa, acima da barra de navegação. */}
      <div aria-hidden className="h-[72px] shrink-0 lg:hidden" />
      <div
        data-barra-de-baixo
        className="fixed inset-x-0 bottom-[calc(var(--altura-barra-de-baixo)+env(safe-area-inset-bottom))] z-30 flex justify-end border-t border-borda-padrao bg-fundo-cabecalho px-4 py-3 lg:sticky lg:bottom-0 lg:-mx-10 lg:px-10 [&>*]:w-full lg:[&>*]:w-auto"
      >
        <Button carregando={gravando} type="submit" disabled={gravando}>
          {gravando ? "Salvando…" : "Salvar alterações"}
        </Button>
      </div>
    </form>
  );
}
