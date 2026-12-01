import { z } from "zod";

/**
 * Regras do cadastro local de pessoas atendidas (E67). Sem CPF e sem a situação da filiação: a recepção
 * confere na hora. Os tamanhos são proteções técnicas, conferidas também no banco (como no E66).
 */
export const LIMITES_DA_PESSOA = { nome: 120, empresa: 120, matricula: 30, parentesco: 40 } as const;

export type CampoDaPessoa = "nome" | "celular" | "empresa" | "matricula" | "titularId" | "parentesco";

export class ErroPessoaAtendida extends Error {
  constructor(
    message: string,
    readonly campo?: CampoDaPessoa,
  ) {
    super(message);
    this.name = "ErroPessoaAtendida";
  }
}

/** O que a tela envia. Textos vazios chegam como "". `titularId` só existe no dependente. */
export type CamposPessoa = {
  nome: string;
  celular: string;
  empresa: string;
  matricula: string;
  titularId: string | null;
  parentesco: string;
};

/** O que vai para o banco: textos limpos, vazio = null, celular só com dígitos. */
export type DadosPessoa = {
  nome: string;
  celular: string | null;
  empresa: string | null;
  matricula: string | null;
  titularId: string | null;
  parentesco: string | null;
};

/** Só os algarismos: "(77) 98888-1234" → "77988881234". */
export const soDigitos = (texto: string) => texto.replace(/\D/g, "");

/** O nome sem acento, em minúsculas e sem espaços sobrando: a coluna `nome_busca`. */
export function nomeParaBusca(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** "77988881234" → "(77) 98888-1234"; "7734210000" → "(77) 3421-0000". */
export function celularEmTexto(digitos: string | null): string {
  if (!digitos) return "";
  if (digitos.length === 11) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
  if (digitos.length === 10) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
  return digitos;
}

const texto = (max: number) => z.string().transform((v) => v.replace(/\s+/g, " ").trim()).pipe(z.string().max(max));
const vazioNulo = (v: string) => (v === "" ? null : v);

const esquema = z.object({
  nome: texto(LIMITES_DA_PESSOA.nome),
  celular: z.string().transform(soDigitos),
  empresa: texto(LIMITES_DA_PESSOA.empresa),
  matricula: texto(LIMITES_DA_PESSOA.matricula),
  titularId: z.string().uuid().nullable(),
  parentesco: texto(LIMITES_DA_PESSOA.parentesco),
});

type Conferencia = { ok: true; dados: DadosPessoa } | { ok: false; mensagem: string; campo: CampoDaPessoa };

const MENSAGEM_DO_CAMPO: Record<CampoDaPessoa, string> = {
  nome: `Escreva o nome (até ${LIMITES_DA_PESSOA.nome} letras).`,
  celular: "Escreva o celular com DDD, só os números: 10 ou 11 dígitos.",
  empresa: `Escreva a empresa (até ${LIMITES_DA_PESSOA.empresa} letras).`,
  matricula: `A matrícula pode ter até ${LIMITES_DA_PESSOA.matricula} caracteres.`,
  titularId: "Escolha o titular de novo na lista.",
  parentesco: `Escreva o parentesco (ex.: Filho, Esposa), até ${LIMITES_DA_PESSOA.parentesco} letras.`,
};

const falha = (campo: CampoDaPessoa): Conferencia => ({ ok: false, campo, mensagem: MENSAGEM_DO_CAMPO[campo] });

/**
 * Confere e limpa os campos (E67). Titular: nome, celular e empresa obrigatórios, matrícula opcional.
 * Dependente: nome e parentesco obrigatórios; celular opcional (vale o do titular); sem empresa nem matrícula.
 */
export function conferirPessoa(campos: CamposPessoa): Conferencia {
  const lido = esquema.safeParse(campos);
  if (!lido.success) return falha((lido.error.issues[0]?.path[0] as CampoDaPessoa | undefined) ?? "nome");
  const d = lido.data;
  if (d.nome === "") return falha("nome");
  if (d.celular !== "" && !/^\d{10,11}$/.test(d.celular)) return falha("celular");
  const dependente = d.titularId !== null;
  if (dependente) {
    if (d.parentesco === "") return falha("parentesco");
    return { ok: true, dados: { nome: d.nome, celular: vazioNulo(d.celular), empresa: null, matricula: null, titularId: d.titularId, parentesco: d.parentesco } };
  }
  if (d.celular === "") return falha("celular");
  if (d.empresa === "") return falha("empresa");
  return {
    ok: true,
    dados: { nome: d.nome, celular: d.celular, empresa: d.empresa, matricula: vazioNulo(d.matricula), titularId: null, parentesco: null },
  };
}

/** Escapa %, _ e \ para usar o termo dentro de um LIKE sem virar coringa. */
export const escaparLike = (termo: string) => termo.replace(/[\\%_]/g, (c) => `\\${c}`);
