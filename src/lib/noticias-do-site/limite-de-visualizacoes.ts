import { createHmac, randomBytes } from "node:crypto";

import { ipParaOLimite } from "@/lib/acesso/ip";

import { diaDaContagem } from "./consultas";

/**
 * Quantas vezes a mesma conexão soma nas “Mais lidas”, por notícia e por dia da Bahia (#152, E95). Limite técnico,
 * fora do Parametro (E71). Passou disso, a notícia abre igual, só não soma. Sem IP conhecido, não há limite.
 *
 * O IP não é guardado (E30): fica só um código embaralhado com uma chave sorteada quando o servidor liga, na memória.
 *
 * shortcut: a memória zera a cada deploy; com mais de uma instância do app, mover para o banco.
 */
const POR_CONEXAO = 3;
/** Teto de códigos lembrados, para a memória não crescer sem fim. */
const MAXIMO_DE_CODIGOS = 50_000;

const chave = randomBytes(32);
const somadas = new Map<string, number>();
let diaAtual = "";

/** Reserva uma soma antes de gravar, para valer também com pedidos ao mesmo tempo. Null: passou do limite. */
export function reservarVisualizacao(cabecalhos: Headers, conteudoId: string, agora = new Date()): { desfazer: () => void } | null {
  // IPv6 pelos primeiros 64 bits: uma casa ou um celular troca o resto do endereço à vontade.
  const ip = ipParaOLimite(cabecalhos, 64);
  if (!ip) return { desfazer: () => {} };
  const dia = diaDaContagem(agora);
  if (dia !== diaAtual) {
    somadas.clear();
    diaAtual = dia;
  }
  const codigo = createHmac("sha256", chave).update(`${ip}|${conteudoId}`).digest("base64");
  const total = somadas.get(codigo) ?? 0;
  if (total >= POR_CONEXAO) return null;
  if (total === 0 && somadas.size >= MAXIMO_DE_CODIGOS) somadas.delete(somadas.keys().next().value!);
  somadas.set(codigo, total + 1);
  return {
    desfazer: () => {
      const atual = somadas.get(codigo) ?? 0;
      if (atual <= 1) somadas.delete(codigo);
      else somadas.set(codigo, atual - 1);
    },
  };
}
