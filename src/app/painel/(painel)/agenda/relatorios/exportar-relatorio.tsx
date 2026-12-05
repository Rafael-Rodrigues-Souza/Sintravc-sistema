"use client";

import { CalendarDays, Download } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTrigger } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { TelaDoRelatorio } from "@/lib/agenda/relatorio/dados";
import { CAMINHO_DOS_RELATORIOS } from "@/lib/agenda/relatorio/endereco";
import { parametrosDoPeriodo, trechoPorExtenso } from "@/lib/agenda/relatorio/periodo";
import {
  NOME_DA_SECAO,
  nomeDaEscolha,
  SECOES,
  SECOES_COM_NOMES,
  SECOES_PADRAO,
  secoesDoFormato,
  temSecaoDeDados,
  type FormatoDoArquivo,
  type SecaoDoArquivo,
} from "@/lib/agenda/relatorio/tipos";
import { diaEmNumeros, horaNaBahia, somarDias } from "@/lib/datas";
import { cn } from "@/lib/utils";

const FORMATOS_NA_TELA: { valor: FormatoDoArquivo; titulo: string; descricao: string }[] = [
  { valor: "pdf", titulo: "PDF", descricao: "Pronto para imprimir e assinar, com totais e período" },
  { valor: "xlsx", titulo: "Planilha (Excel)", descricao: "Para conferir e fazer contas próprias" },
];

const FALHA_AO_GERAR = "Não foi possível gerar o arquivo. Tente de novo em instantes.";

const AINDA_NAO_TERMINOU = { dia: "O dia ainda não terminou", mes: "O mês ainda não fechou", ano: "O ano ainda não fechou", personalizado: "O período ainda não terminou" };

/** O nome do arquivo que o servidor mandou (filename* em UTF-8, ou o filename simples). */
function nomeDoArquivo(disposicao: string | null, reserva: string): string {
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposicao ?? "");
  if (utf8) return decodeURIComponent(utf8[1]!);
  return /filename="([^"]+)"/i.exec(disposicao ?? "")?.[1] ?? reserva;
}

/**
 * O Exportar dos Relatórios (Figma 218:35770, RF66, E69): período com “Alterar”, o aviso quando o período ainda
 * não terminou (R17), PDF ou planilha, as seções e o aviso de LGPD quando vão nomes. O arquivo é gerado na hora
 * pelo servidor (POST), baixado aqui e nunca guardado; o servidor registra na Atividade. `campoDoPeriodo` é o
 * id do campo que recebe o foco no “Alterar”.
 */
export function ExportarRelatorio({ tela, campoDoPeriodo, className }: { tela: TelaDoRelatorio; campoDoPeriodo: string; className?: string }) {
  const [aberto, setAberto] = React.useState(false);
  const [formato, setFormato] = React.useState<FormatoDoArquivo>("pdf");
  const [secoes, setSecoes] = React.useState<SecaoDoArquivo[]>([...SECOES_PADRAO]);
  const [gerando, setGerando] = React.useState(false);
  const focarOPeriodo = React.useRef(false);

  const disponiveis = secoesDoFormato(formato);
  const marcadas = secoes.filter((s) => disponiveis.includes(s));
  const semSecao = !temSecaoDeDados(marcadas);
  const comNomes = marcadas.some((s) => SECOES_COM_NOMES.includes(s));

  const marcar = (secao: SecaoDoArquivo, marcada: boolean) =>
    setSecoes((atual) => (marcada ? SECOES.filter((s) => s === secao || atual.includes(s)) : atual.filter((s) => s !== secao)));

  async function gerar() {
    setGerando(true);
    try {
      const resposta = await fetch(`${CAMINHO_DOS_RELATORIOS}/exportar`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ periodo: parametrosDoPeriodo(tela.periodo), servico: tela.escolha, formato, secoes: marcadas }),
      });
      if (!resposta.ok) {
        // Os erros previstos (401, 403, 404, 400) trazem um texto próprio; um erro do servidor pode trazer HTML.
        const mensagem = resposta.status >= 500 ? FALHA_AO_GERAR : (await resposta.text()) || FALHA_AO_GERAR;
        toast.error(mensagem, { duration: Infinity, closeButton: true });
        return;
      }
      const nome = nomeDoArquivo(resposta.headers.get("content-disposition"), `relatorio-atendimentos.${formato}`);
      const url = URL.createObjectURL(await resposta.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = nome;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setAberto(false);
      toast.success("Arquivo gerado", { description: `${nome}. A exportação ficou registrada em Atividade.` });
    } catch {
      toast.error("Não foi possível gerar o arquivo. Confira a internet e tente de novo.", { duration: Infinity, closeButton: true });
    } finally {
      setGerando(false);
    }
  }

  const agora = new Date();
  const fimMaisUm = somarDias(tela.periodo.ate, 1);
  // Com o ano quando ele muda: “1º de janeiro de 2027”.
  const aPartirDe = trechoPorExtenso(fimMaisUm, fimMaisUm, { comAno: fimMaisUm.slice(0, 4) !== tela.hoje.slice(0, 4) }).replace(/^1 de/, "1º de");

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        <Button className={className}>
          <Download aria-hidden />
          Exportar relatório
        </Button>
      </DialogTrigger>
      <DialogContent
        onCloseAutoFocus={(e) => {
          // “Alterar” fecha e leva ao período; senão, o foco volta ao botão (padrão).
          if (!focarOPeriodo.current) return;
          focarOPeriodo.current = false;
          e.preventDefault();
          document.getElementById(campoDoPeriodo)?.focus();
        }}
      >
        <DialogHeader titulo="Exportar relatório" descricao="Para a prestação de contas. Cada arquivo gerado fica registrado em Atividade." />
        <DialogBody>
          <div className="flex flex-col gap-2">
            <p className="texto-pequeno font-semibold text-texto-primario">Período</p>
            <div className="flex items-center gap-2.5 rounded-md bg-fundo-superficie-alt py-2 pr-2 pl-3.5">
              <CalendarDays aria-hidden className="size-[18px] shrink-0 text-texto-secundario" />
              <span className="min-w-0 flex-1 texto-corpo text-texto-primario">
                {tela.rotulo} · {nomeDaEscolha(tela.escolha, tela.servicos)}
              </span>
              <Button
                type="button"
                variant="secundario"
                size="pequeno"
                className="border-0 text-destaque-azul"
                onClick={() => {
                  focarOPeriodo.current = true;
                  setAberto(false);
                }}
              >
                Alterar
              </Button>
            </div>
          </div>

          {tela.emAndamento ? (
            <Alerta tipo="aviso" titulo={AINDA_NAO_TERMINOU[tela.periodo.tipo]}>
              O arquivo traz os dados até hoje, {diaEmNumeros(tela.hoje)}, às {horaNaBahia(agora)}. Para a prestação de contas final, exporte a partir de {aPartirDe}.
            </Alerta>
          ) : null}

          <fieldset className="flex flex-col gap-2.5">
            <legend id="exportar-formato" className="mb-2.5 texto-pequeno font-semibold text-texto-primario">
              Formato
            </legend>
            <RadioGroup aria-labelledby="exportar-formato" value={formato} onValueChange={(v) => setFormato(v as FormatoDoArquivo)} className="grid gap-3 sm:grid-cols-2">
              {FORMATOS_NA_TELA.map((f) => (
                <label
                  key={f.valor}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-lg border p-4",
                    formato === f.valor ? "border-destaque-azul bg-destaque-azul-suave" : "border-borda-padrao",
                  )}
                >
                  <RadioGroupItem value={f.valor} aria-describedby={`exportar-${f.valor}-descricao`} className="mt-0.5" />
                  <span className="flex flex-col gap-0.5">
                    <span className="texto-corpo font-semibold text-texto-primario">{f.titulo}</span>
                    <span id={`exportar-${f.valor}-descricao`} className="texto-pequeno text-texto-secundario">
                      {f.descricao}
                    </span>
                  </span>
                </label>
              ))}
            </RadioGroup>
          </fieldset>

          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1.5 texto-pequeno font-semibold text-texto-primario">Incluir no arquivo</legend>
            {disponiveis.map((secao) => (
              <label key={secao} className="flex min-h-8 cursor-pointer items-center gap-3 texto-pequeno text-texto-primario pointer-coarse:min-h-11">
                <Checkbox checked={marcadas.includes(secao)} onCheckedChange={(v) => marcar(secao, v === true)} />
                {NOME_DA_SECAO[secao]}
              </label>
            ))}
            {semSecao ? (
              <p role="alert" className="texto-pequeno text-status-perigo-texto">
                Marque pelo menos uma seção com dados.
              </p>
            ) : null}
          </fieldset>

          {comNomes ? (
            // Texto provisório do Figma: depende do advogado do sindicato (D13).
            <Alerta tipo="informacao" titulo="A lista tem dados pessoais">
              Nome e matrícula dos associados. Use o arquivo só para a prestação de contas e guarde com cuidado (LGPD).
            </Alerta>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="secundario" onClick={() => setAberto(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={gerar} disabled={semSecao || gerando} aria-busy={gerando}>
            <Download aria-hidden />
            {gerando ? "Gerando…" : "Gerar e baixar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
