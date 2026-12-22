/**
 * Limite de erros de login por IP (#151, E92): senha ou código errados de um mesmo endereço, em
 * qualquer conta. Passou do limite, o endereço espera, sem conferir a senha e sem contar na conta
 * de ninguém: quem erra de propósito não mantém bloqueada a conta de outra pessoa.
 *
 * Limite técnico, fora do Parametro (E71). Sem IP conhecido, não há limite (vale o da conta, RN05).
 * Atrás do Cloudflare, o IP precisa vir do cf-connecting-ip (ip.ts, #117): senão todos dividem um IP.
 *
 * shortcut: guardado na memória do processo, que zera a cada deploy e não guarda IP no banco
 * (LGPD, E30); com mais de uma instância do app, mover para o banco.
 */
export const ERROS_POR_IP = 20;
export const JANELA_DO_IP_MS = 15 * 60_000;
/** Teto de endereços lembrados, para a memória não crescer sem fim. */
const MAXIMO_DE_IPS = 10_000;

const erros = new Map<string, number[]>();

function recentes(ip: string, agora: Date): number[] {
  const desde = agora.getTime() - JANELA_DO_IP_MS;
  const lista = (erros.get(ip) ?? []).filter((quando) => quando > desde && quando <= agora.getTime());
  if (lista.length === 0) erros.delete(ip);
  else erros.set(ip, lista);
  return lista;
}

/** Minutos que o endereço ainda espera, ou null se pode tentar. */
export function esperaDoIp(ip: string | null, agora: Date): number | null {
  if (!ip) return null;
  const lista = recentes(ip, agora);
  if (lista.length < ERROS_POR_IP) return null;
  return Math.max(1, Math.ceil((lista[lista.length - ERROS_POR_IP]! + JANELA_DO_IP_MS - agora.getTime()) / 60_000));
}

export function anotarErroDoIp(ip: string | null, agora: Date) {
  if (!ip) return;
  if (!erros.has(ip) && erros.size >= MAXIMO_DE_IPS) erros.delete(erros.keys().next().value!);
  erros.set(ip, [...recentes(ip, agora), agora.getTime()]);
}
