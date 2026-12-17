import type { Metadata } from "next";

import { exigirArea } from "@/lib/acesso/sessao-da-equipe";
import { urlPublica } from "@/lib/armazenamento";
import { dataNaBahia } from "@/lib/datas";
import { lerEnvArmazenamento } from "@/lib/env";
import { limitesDaMidia } from "@/lib/midia/enviar";
import { erroDeTamanho } from "@/lib/midia/erros";
import { lerParametro } from "@/lib/parametros";
import {
  categoriasDeBeneficios,
  contarPorAba,
  filtrarParceiros,
  listarParceiros,
  parceriasVencendo,
} from "@/lib/parceiros/parceiros";
import { ABAS, diaDoComeco, diaDoValidoAte, NOME_DO_PUBLICO, textoDoPrazo, validoAteEmTexto, type Aba } from "@/lib/parceiros/regras";
import { ehUuid } from "@/lib/uuid";

import { AreaBeneficios, type ParceiroNaTela } from "./area-beneficios";

export const metadata: Metadata = { title: "Benefícios" };

/**
 * Benefícios no painel (RF47, RN57, P5; Figma 167:17772 e o painel 167:18087). Só o ADM (RN08).
 * O seletor “Mostrar” por situação (pelo relógio, E64 e E86) e o de categoria; o aviso das parcerias que vencem
 * em breve; “Novo parceiro”. Sem frame mobile: segue o E50. `?novo=1` abre o formulário vazio;
 * `?parceiro=<id>` abre o parceiro (link do “Usado em” da Mídia).
 */
export default async function PaginaBeneficios({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string; categoria?: string; novo?: string; parceiro?: string }>;
}) {
  const pessoa = await exigirArea("beneficios");
  const pedido = await searchParams;
  const aba = (ABAS as readonly string[]).includes(pedido.aba ?? "") ? (pedido.aba as Aba) : "todos";
  const agora = new Date();
  const deps = { quem: pessoa.quem, agora };

  const [todos, vencendo, categorias, midia, descricaoMax, comoUsarMax, logoMax] = await Promise.all([
    listarParceiros(deps),
    parceriasVencendo(deps),
    categoriasDeBeneficios(deps),
    limitesDaMidia(),
    lerParametro("beneficios.descricao_maximo"),
    lerParametro("beneficios.como_usar_maximo"),
    lerParametro("beneficios.logo_maximo_bytes"),
  ]);
  const categoriaId = ehUuid(pedido.categoria) && categorias.some((c) => c.id === pedido.categoria) ? pedido.categoria : null;
  const env = lerEnvArmazenamento();

  const paraTela = (c: (typeof todos)[number]): ParceiroNaTela => ({
    id: c.id,
    nome: c.nome,
    descricao: c.descricao,
    categoriaNome: c.categoriaNome,
    publicoNome: NOME_DO_PUBLICO[c.publico],
    descontoPct: c.descontoPct,
    descontoNaoDivulgado: c.descontoNaoDivulgado,
    logoUrl: c.logoChave ? urlPublica(c.logoChave, env) : null,
    validoAte: c.venceEm ? validoAteEmTexto(c.venceEm) : null,
    comecaEm: c.comecaEm ? dataNaBahia(c.comecaEm) : null,
    situacao: c.situacao,
    podeExcluir: c.situacao === "rascunho" && !c.jaPublicado,
    formulario: {
      id: c.id,
      situacao: c.situacao,
      logo: c.logoMidiaId && c.logoChave ? { id: c.logoMidiaId, url: urlPublica(c.logoChave, env), nome: c.logoNome ?? "", alt: c.logoAlt ?? "" } : null,
      campos: {
        nome: c.nome,
        descricao: c.descricao ?? "",
        logoMidiaId: c.logoMidiaId ?? "",
        categoriaId: c.categoriaId ?? "",
        desconto: c.descontoPct === null ? "" : String(c.descontoPct),
        descontoNaoDivulgado: c.descontoNaoDivulgado,
        comoUsar: c.comoUsar ?? "",
        publico: c.publico,
        comecaEm: c.comecaEm ? diaDoComeco(c.comecaEm) : "",
        validoAte: c.venceEm ? diaDoValidoAte(c.venceEm) : "",
        enderecoOuSite: c.enderecoOuSite ?? "",
      },
    },
  });
  const itens = filtrarParceiros(todos, aba, categoriaId).map(paraTela);
  const abrir = ehUuid(pedido.parceiro) ? todos.find((c) => c.id === pedido.parceiro) : undefined;

  const tamanhoDoLogo = Math.min(midia.tamanhoMaximoBytes, logoMax);
  return (
    <AreaBeneficios
      aba={aba}
      categoriaId={categoriaId}
      contagem={contarPorAba(todos, categoriaId)}
      itens={itens}
      categorias={categorias}
      vencendo={vencendo.map((v) => ({ id: v.id, nome: v.nome, quando: `${textoDoPrazo(v.dias)} (${validoAteEmTexto(v.venceEm)})` }))}
      limites={{
        textos: { descricaoMax, comoUsarMax },
        logo: { tamanhoMaximoBytes: tamanhoDoLogo, mensagemDeTamanho: erroDeTamanho(tamanhoDoLogo).message },
      }}
      novo={pedido.novo === "1"}
      abrir={abrir ? paraTela(abrir).formulario : undefined}
    />
  );
}
