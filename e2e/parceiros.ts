import { expect, type Page } from "@playwright/test";
import sharp from "sharp";

import { bahiaEmCampos, somarDias } from "../src/lib/datas";
import { apertar } from "./entrar";
import { consultar } from "./radio";

/**
 * Ajudantes dos e2e dos Benefícios (E64). Cada teste começa sem parceiros e com as categorias de
 * teste; no fim, apaga os parceiros, os logos enviados (o midia.spec começa com a Mídia vazia) e as
 * categorias.
 */

export const CATEGORIA = "Saúde e2e";
export const OUTRA_CATEGORIA = "Educação e2e";

export async function limparBeneficios() {
  await consultar((sql) => sql`update destaque_home set parceiro_id = null, destino = 'beneficios' where parceiro_id is not null returning id`).catch(() => []);
  await consultar((sql) => sql`delete from midia_uso where dono_tipo = 'parceiro' returning midia_id`);
  await consultar((sql) => sql`delete from parceiro returning id`);
  await consultar((sql) => sql`delete from midia where nome_arquivo like 'logo-e2e-%' returning id`);
  await consultar((sql) => sql`delete from categoria where nome like '% e2e' and 'beneficios' = any(escopos) returning id`);
}

export async function prepararBeneficios() {
  await limparBeneficios();
  await consultar((sql) => sql`
    insert into categoria (nome, cor, ordem, escopos)
    values (${CATEGORIA}, 'verde', 80, '{beneficios}'), (${OUTRA_CATEGORIA}, 'azul', 81, '{beneficios}')
    returning id`);
}

/** O dia de hoje mais `dias`, no horário da Bahia ("AAAA-MM-DD", o valor do campo de data). */
export function diaDaqui(dias: number) {
  return somarDias(bahiaEmCampos(new Date()).data, dias);
}

/** "31/12/2026", como a tela mostra. */
export function diaNaTela(dia: string) {
  const [ano, mes, d] = dia.split("-");
  return `${d}/${mes}/${ano}`;
}

/** Um parceiro direto no banco, para os testes que não são do formulário. */
export async function parceiroNoBanco({
  nome,
  estado = "publicado",
  desconto = 15,
  validoAte,
  comecaEm,
  categoria = CATEGORIA,
  comoUsar = null,
}: {
  nome: string;
  estado?: "rascunho" | "agendado" | "publicado" | "arquivado";
  desconto?: number;
  validoAte?: string;
  comecaEm?: string;
  categoria?: string;
  comoUsar?: string | null;
}) {
  const logo = await sharp({ create: { width: 200, height: 200, channels: 3, background: "#0b6e4f" } }).png().toBuffer();
  const [midia] = await consultar((sql) => sql<{ id: string }[]>`
    insert into midia (chave_r2, nome_arquivo, tipo, mime, largura, altura, bytes, alt, enviado_por)
    values (${`e2e/logo-${Date.now()}-${Math.random()}.png`}, ${`logo-e2e-${nome}.png`}, 'imagem', 'image/png', 200, 200, ${logo.length}, null,
            (select id from pessoa_equipe order by criado_em limit 1))
    returning id`);
  const [linha] = await consultar((sql) => sql<{ id: string }[]>`
    insert into parceiro (nome, logo_midia_id, categoria_id, desconto_pct, como_usar, publico, comeca_em, vence_em, estado, ja_publicado, criado_por, atualizado_por)
    values (${nome}, ${midia!.id}, (select id from categoria where nome = ${categoria}), ${desconto}, ${comoUsar}, 'associado',
            ${comecaEm ? `${comecaEm}T00:00:00-03:00` : null}, ${validoAte ? `${somarDias(validoAte, 1)}T00:00:00-03:00` : null},
            ${estado}, ${estado !== "rascunho"},
            (select id from pessoa_equipe order by criado_em limit 1), (select id from pessoa_equipe order by criado_em limit 1))
    returning id`);
  await consultar((sql) => sql`insert into midia_uso (midia_id, dono_tipo, dono_id) values (${midia!.id}, 'parceiro', ${linha!.id}) returning midia_id`);
  return linha!.id;
}

/** Envia um logo novo pelo seletor da Mídia, como a pessoa faria, e usa. */
export async function enviarLogoPelaTela(page: Page, nome: string, { toque = false } = {}) {
  const formulario = page.getByRole("dialog").first();
  await apertar(formulario.getByRole("button", { name: /Escolher logo|Trocar arquivo/ }), toque);
  const seletor = page.getByRole("dialog", { name: "Logo da empresa" });
  const logo = await sharp({ create: { width: 400, height: 400, channels: 4, background: { r: 2, g: 72, b: 141, alpha: 1 } } }).png().toBuffer();
  const arquivo = `logo-e2e-${nome.toLowerCase().replace(/\W+/g, "-")}-${Date.now()}.png`;
  await seletor.getByTestId("entrada-arquivos").setInputFiles({ name: arquivo, mimeType: "image/png", buffer: logo });
  await expect(seletor.getByRole("button", { name: arquivo, pressed: true })).toBeVisible();
  await apertar(seletor.getByRole("button", { name: "Usar este arquivo" }), toque);
  await expect(seletor).toBeHidden();
  return arquivo;
}

/** “Novo parceiro” pela tela: logo, nome, categoria, desconto (ou “Não divulgar o valor”) e o resto do que vier. */
export async function cadastrarParceiroPelaTela(
  page: Page,
  dados: { nome: string; desconto: string | "não divulgar"; descricao?: string; comoUsar?: string; comecaEm?: string; validoAte?: string; dependentes?: boolean },
  { toque = false, botao = "Publicar parceiro" }: { toque?: boolean; botao?: string } = {},
) {
  await apertar(page.getByRole("button", { name: "Novo parceiro" }).first(), toque);
  const formulario = page.getByRole("dialog").first();
  await expect(formulario.getByRole("heading", { name: "Novo parceiro" })).toBeVisible();
  await enviarLogoPelaTela(page, dados.nome, { toque });
  await formulario.getByLabel("Nome da empresa *").fill(dados.nome);
  if (dados.descricao) await formulario.getByLabel("Descrição curta").fill(dados.descricao);
  await formulario.getByLabel("Categoria *").selectOption({ label: CATEGORIA });
  if (dados.desconto === "não divulgar") {
    await apertar(formulario.getByRole("checkbox", { name: "Não divulgar o valor" }), toque);
    await expect(formulario.getByLabel("Desconto *")).toBeDisabled();
  } else {
    await formulario.getByLabel("Desconto *").fill(dados.desconto);
  }
  if (dados.comoUsar) await formulario.getByLabel("Como usar").fill(dados.comoUsar);
  if (dados.dependentes) await apertar(formulario.getByRole("radio", { name: "Associado e dependentes" }), toque);
  if (dados.comecaEm) await formulario.getByLabel("Começa em (opcional)").fill(dados.comecaEm);
  if (dados.validoAte) await formulario.getByLabel("Válido até").fill(dados.validoAte);
  // Abaixo de lg (folha inferior), o botão encurta: “Publicar”, “Agendar”.
  const nomeDoBotao = new RegExp(`^${botao.replace(" parceiro", "")}( parceiro)?$`);
  await apertar(formulario.getByRole("button", { name: nomeDoBotao }), toque);
  await expect(formulario).toBeHidden();
}
