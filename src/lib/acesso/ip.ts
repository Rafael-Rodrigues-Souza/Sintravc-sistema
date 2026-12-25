import { getIP } from "better-auth/api";

/**
 * De onde sai o IP de quem acessa (E76): a sessão do Better Auth e o registro de acesso usam estas
 * mesmas opções. Atrás do Cloudflare (#2), troque o cabeçalho aqui por "cf-connecting-ip" ou
 * acrescente `trustedProxies`: sem eles, o Better Auth só aceita um IP no x-forwarded-for.
 * `ipv6Subnet: 128` guarda o IPv6 inteiro (o padrão corta em /64, o que não serve de registro).
 */
export const OPCOES_DO_IP = { ipAddressHeaders: ["x-forwarded-for"], ipv6Subnet: 128 };

/** O IP da requisição, ou null se não der para saber com segurança. */
export function ipDaRequisicao(cabecalhos: Headers, ipv6Subnet: 64 | 128 = 128): string | null {
  return getIP(cabecalhos, { advanced: { ipAddress: { ...OPCOES_DO_IP, ipv6Subnet } } });
}

/**
 * O IP para o limite de erros (E92): só quando o pedido traz o cabeçalho. Fora de produção, o Better
 * Auth troca a falta de IP por 127.0.0.1, e todos os pedidos sem cabeçalho dividiriam um limite.
 */
export function ipParaOLimite(cabecalhos: Headers, ipv6Subnet?: 64 | 128): string | null {
  return OPCOES_DO_IP.ipAddressHeaders.some((nome) => cabecalhos.has(nome)) ? ipDaRequisicao(cabecalhos, ipv6Subnet) : null;
}
