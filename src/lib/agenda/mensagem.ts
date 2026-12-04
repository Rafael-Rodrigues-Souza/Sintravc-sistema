import { bahiaEmCampos } from "@/lib/datas";

import { horaFalada } from "./regras";

/** “05/03”, o dia de um instante no calendário da Bahia. */
const diaEMes = (instante: Date) => {
  const [, mes, dia] = bahiaEmCampos(instante).data.split("-");
  return `${dia}/${mes}`;
};

/**
 * A mensagem pronta para a recepção avisar a pessoa por telefone ou WhatsApp (RN28, RN35, E68). Serve para o
 * titular e para o dependente (no dependente sem celular, quem recebe é o titular), por isso fala “o
 * atendimento de {nome}”. A tela deixa editar antes de confirmar.
 */
export function mensagemParaPessoa({
  pessoa,
  servico,
  inicio,
  motivo,
  remarcadoPara,
}: {
  pessoa: string;
  servico: string;
  inicio: Date;
  motivo: string;
  /** Sem isto, a mensagem é de cancelamento. */
  remarcadoPara?: Date | null;
}): string {
  const quando = `${diaEMes(inicio)} às ${horaFalada(inicio)}`;
  const oQue = remarcadoPara ? `foi remarcado para ${diaEMes(remarcadoPara)} às ${horaFalada(remarcadoPara)}` : "foi cancelado";
  const porque = motivo.trim() ? ` Motivo: ${motivo.trim().replace(/\.$/, "")}.` : "";
  return `Olá! Aqui é do SINTRAVC. O atendimento de ${pessoa} em ${servico}, ${quando}, ${oQue}.${porque}`;
}
