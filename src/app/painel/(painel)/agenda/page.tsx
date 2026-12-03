import type { Metadata } from "next";

import { exigirArea } from "@/lib/acesso/sessao-da-equipe";
import { agendaDosDias, filtroDaPessoa } from "@/lib/agenda/leitura";
import { contarPendentes } from "@/lib/agenda/pendentes";
import { diasDaSemanaDe, hojeNaBahia } from "@/lib/agenda/regras";
import { somarDias } from "@/lib/datas";
import { lerParametro } from "@/lib/parametros";
import { pessoaPorId } from "@/lib/pessoas-atendidas/pessoas";
import { pode } from "@/lib/permissoes";
import { ehUuid } from "@/lib/uuid";

import { AreaAgenda } from "./area-agenda";

export const metadata: Metadata = { title: "Agenda" };

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Agenda do dia e da semana (E67, RF56; Figma 190:25249, as variações 205:32599, 205:32887 e 244:37142
 * e o mobile 191:26309). O filtro de serviços fica salvo por pessoa (RN21). `?dia=` e `?ver=semana`
 * escolhem o período; `?novo=1` abre o Novo agendamento (Figma 193:29683), já com `servico`, `inicio`
 * e `pessoa` quando vêm de um horário livre ou da aba Pessoas atendidas. `?agendamento=` abre o detalhe do
 * atendimento e `?pendentes=1`, a lista da presença pendente (E68).
 */
export default async function PaginaAgenda({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string; ver?: string; novo?: string; servico?: string; inicio?: string; pessoa?: string; agendamento?: string; pendentes?: string }>;
}) {
  const pessoa = await exigirArea("agenda");
  const pedido = await searchParams;
  const agora = new Date();
  const hoje = hojeNaBahia(agora);
  const dia = pedido.dia && DIA.test(pedido.dia) ? pedido.dia : hoje;
  const semana = pedido.ver === "semana";
  const deps = { quem: pessoa.quem };

  const [filtro, antecedenciaDias, pendentes] = await Promise.all([filtroDaPessoa(deps), lerParametro("agendamento.antecedencia_maxima_dias"), contarPendentes(deps)]);
  const agenda = await agendaDosDias({ dias: semana ? diasDaSemanaDe(dia) : [dia], filtro }, deps);
  const pessoaInicial = pedido.novo && ehUuid(pedido.pessoa) ? await pessoaPorId(pedido.pessoa, deps) : null;

  return (
    <AreaAgenda
      key={`${dia}-${semana}`}
      hoje={hoje}
      dia={dia}
      semana={semana}
      ultimoDia={somarDias(hoje, antecedenciaDias)}
      filtro={filtro}
      ehAtendimento={pessoa.quem.perfil === "ATD"}
      servicos={agenda.servicos}
      visiveis={agenda.visiveis}
      dias={agenda.dias}
      podeCadastrarPessoa={pode(pessoa.quem, "cadastrar", { tipo: "pessoa_atendida" })}
      podeExcecaoSuspensao={pode(pessoa.quem, "excecao_suspensao", { tipo: "agenda", servico: { responsaveisIds: [] } })}
      podeCriarServico={pode(pessoa.quem, "criar", { tipo: "servico", responsaveisIds: [] })}
      agendamentoInicial={ehUuid(pedido.agendamento) ? pedido.agendamento : null}
      pendentes={pendentes}
      verPendentes={pedido.pendentes === "1"}
      novo={
        pedido.novo
          ? {
              servicoId: ehUuid(pedido.servico) ? pedido.servico : null,
              inicio: pedido.inicio && !Number.isNaN(Date.parse(pedido.inicio)) ? pedido.inicio : null,
              dia: pedido.dia && DIA.test(pedido.dia) ? pedido.dia : null,
              pessoa: pessoaInicial,
            }
          : null
      }
    />
  );
}
