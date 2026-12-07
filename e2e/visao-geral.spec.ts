import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { consultar } from "./banco";
import { apertar } from "./entrar";
import { entrarComo, semAnimacao, semRolagemLateral } from "./responsivo";

// Visão geral (US20, RF32, RN44, E74) pela tela: as tarefas de “Precisa de atenção” levam à correção, o
// “Encerrar agora” pede confirmação, e quem não tem a Visão geral vai para a própria área.

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "com" | "admCom" | "atd" | "admAtd", PessoaDeTeste>;

const EDITAL = "Edital de eleição da CIPA visão geral e2e";
const COMUNICADO = "Feriado de Finados visão geral e2e";

const NOTICIA = "Campanha de saúde busca global e2e";

const limpar = () =>
  consultar(async (sql) => {
    await sql`delete from comunicado where titulo = ${COMUNICADO}`;
    await sql`delete from notificacao_equipe where tipo like 'e2e.%'`;
    await sql`delete from conteudo where titulo = ${NOTICIA}`;
    return sql`delete from conteudo where titulo = ${EDITAL} returning id`;
  });
test.beforeAll(limpar);
test.afterAll(limpar);

/** Edital no ar com a vigência terminando em 2 dias (na Bahia), na versão publicada. */
async function editalVencendo() {
  const [linha] = await consultar(
    (sql) => sql`with fim as (select ((now() at time zone 'America/Bahia')::date + 2)::text as dia),
      c as (
        insert into conteudo (tipo, titulo, estado, versao, ja_publicado, publicado_em, slug, autor_id, atualizado_por)
        values ('edital', ${EDITAL}, 'publicado', 1, true, now(), 'edital-cipa-visao-geral-e2e', ${pessoas.adm.id}, ${pessoas.adm.id})
        returning id
      ),
      d as (
        insert into documento (conteudo_id, tipo, tem_vigencia, vigencia_inicio, vigencia_fim)
        select c.id, 'edital', true, '2026-01-01', fim.dia::date from c, fim
      )
      insert into conteudo_versao (conteudo_id, versao, criado_por, snapshot)
      select c.id, 1, ${pessoas.adm.id}, jsonb_build_object('formato', 1, 'tipo', 'edital',
        'dados', jsonb_build_object('titulo', ${EDITAL}::text, 'temVigencia', true, 'vigenciaInicio', '2026-01-01', 'vigenciaFim', fim.dia))
      from c, fim
      returning conteudo_id as id`,
  );
  return linha!.id as string;
}

const atencao = (page: Page) => page.getByRole("region", { name: "Precisa de atenção" });

test("CA-US20.1 · edital com a vigência terminando em 2 dias aparece com Revisar, que abre o editor", async ({ page }) => {
  const id = await editalVencendo();
  await entrarComo(page, pessoas.adm, "/painel");
  await expect(page.getByRole("heading", { level: 1, name: /^(Bom dia|Boa tarde|Boa noite), Mariana$/ })).toBeVisible();

  const tarefa = atencao(page).getByRole("listitem").filter({ hasText: `${EDITAL} encerra a vigência em 2 dias` });
  await expect(tarefa).toBeVisible();
  await tarefa.getByRole("link", { name: `Revisar: ${EDITAL} encerra a vigência em 2 dias` }).click();
  await expect(page).toHaveURL(new RegExp(`/painel/conteudos/documento/${id}$`));

  // A Comunicação não altera documento: não vê a tarefa (lista de permitidas).
  await page.context().clearCookies();
  await entrarComo(page, pessoas.com, "/painel");
  await expect(atencao(page)).toBeVisible();
  await expect(atencao(page)).not.toContainText(EDITAL);
});

test("Encerrar agora · pede confirmação, avisa e tira o comunicado da Visão geral e do site", async ({ page }) => {
  await consultar(
    (sql) => sql`insert into comunicado (titulo, texto, inicio, fim, ordem_fila, estado, ja_publicado, publicado_em, criado_por, atualizado_por)
      values (${COMUNICADO}, 'A sede atende das 8h às 12h.', now() - interval '1 hour', now() + interval '2 days', -1000, 'publicado', true, now(), ${pessoas.adm.id}, ${pessoas.adm.id})
      returning id`,
  );
  await entrarComo(page, pessoas.adm, "/painel");
  const bloco = page.getByRole("region", { name: `Comunicado no ar: “${COMUNICADO}”` });
  await expect(bloco).toBeVisible();

  await bloco.getByRole("button", { name: "Encerrar agora" }).click();
  const confirmacao = page.getByRole("alertdialog", { name: "Encerrar comunicado?" });
  await expect(confirmacao).toContainText(COMUNICADO);
  // Desistir mantém no ar.
  await confirmacao.getByRole("button", { name: "Manter no ar" }).click();
  await expect(bloco).toBeVisible();

  await bloco.getByRole("button", { name: "Encerrar agora" }).click();
  await page.getByRole("alertdialog", { name: "Encerrar comunicado?" }).getByRole("button", { name: "Encerrar agora" }).click();
  await expect(page.getByText("Comunicado encerrado: a faixa saiu do site")).toBeVisible();
  await expect(bloco).toBeHidden();

  const [registro] = await consultar(
    (sql) => sql`select a.acao from atividade a join comunicado c on c.id::text = a.alvo_id where c.titulo = ${COMUNICADO} and a.acao = 'comunicado.encerrar' order by a.id desc limit 1`,
  );
  expect(registro?.acao).toBe("comunicado.encerrar");
});

test("ADM Atendimento e Atendimento não têm Visão geral: vão para a Agenda", async ({ page }) => {
  await entrarComo(page, pessoas.admAtd, "/painel");
  await expect(page).toHaveURL(/\/painel\/agenda/);
  await page.context().clearCookies();
  await entrarComo(page, pessoas.atd, "/painel");
  await expect(page).toHaveURL(/\/painel\/agenda/);
});

test("Notificações · o sino mostra as não lidas, abrir leva à tela e marca como lida, e Esc devolve o foco ao sino", async ({ page }) => {
  await consultar(
    (sql) => sql`insert into notificacao_equipe (pessoa_id, tipo, texto, link) values
      (${pessoas.adm.id}, 'e2e.aviso', 'Aviso que leva aos comunicados', '/painel/comunicados'),
      (${pessoas.adm.id}, 'e2e.aviso', 'Aviso com link de fora', 'https://exemplo.com/painel/x'),
      (${pessoas.com.id}, 'e2e.aviso', 'Aviso só da Comunicação', '/painel/conteudos')
      returning id`,
  );
  await entrarComo(page, pessoas.adm, "/painel");
  const sino = page.getByRole("button", { name: /^Notificações, \d+ não lidas$/ });
  await expect(sino).toBeVisible();

  // Teclado: abre, Esc fecha e o foco volta ao sino.
  await sino.focus();
  await page.keyboard.press("Enter");
  const painel = page.getByRole("dialog", { name: "Notificações" });
  await expect(painel.getByRole("button", { name: /Aviso que leva aos comunicados/ })).toBeVisible();
  await expect(painel).not.toContainText("Aviso só da Comunicação");
  await page.keyboard.press("Escape");
  await expect(painel).toBeHidden();
  await expect(sino).toBeFocused();

  // O link de fora do painel não é seguido: só marca como lida.
  await sino.click();
  await painel.getByRole("button", { name: /Aviso com link de fora/ }).click();
  await expect(page).toHaveURL(/\/painel$/);
  await painel.getByRole("button", { name: "Todas", exact: true }).click();
  await expect(painel.getByRole("button", { name: /Aviso com link de fora/ })).not.toContainText("não lida");

  // Abrir o aviso leva à tela e marca como lido.
  await painel.getByRole("button", { name: /Aviso que leva aos comunicados/ }).click();
  await expect(page).toHaveURL(/\/painel\/comunicados$/);
  const [lida] = await consultar((sql) => sql`select lida_em from notificacao_equipe where texto = 'Aviso que leva aos comunicados'`);
  expect(lida?.lida_em).not.toBeNull();
});

test("Notificações · com mais de 50 não lidas, a aba “Não lidas” mostra o mesmo número do sino", async ({ page }) => {
  // A lista carrega só as 50 mais novas (E74); o número vem da contagem, como no sino.
  await consultar(
    (sql) => sql`insert into notificacao_equipe (pessoa_id, tipo, texto)
      select ${pessoas.adm.id}, 'e2e.muitas', 'Aviso ' || n from generate_series(1, 51) n returning id`,
  );
  await entrarComo(page, pessoas.adm, "/painel");
  const [linha] = await consultar((sql) => sql`select count(*)::int as total from notificacao_equipe where pessoa_id = ${pessoas.adm.id} and lida_em is null`);
  const total = Number(linha?.total);
  expect(total).toBeGreaterThan(50);
  await page.getByRole("button", { name: `Notificações, ${total} não lidas` }).click();
  await expect(page.getByRole("dialog", { name: "Notificações" }).getByRole("button", { name: `Não lidas (${total})` })).toBeVisible();
});

test("Busca global · Ctrl K abre, as setas escolhem, Enter abre e Esc fecha devolvendo o foco", async ({ page }) => {
  const [noticia] = await consultar(
    (sql) => sql`insert into conteudo (tipo, titulo, autor_id, atualizado_por) values ('noticia', ${NOTICIA}, ${pessoas.adm.id}, ${pessoas.adm.id}) returning id`,
  );
  await entrarComo(page, pessoas.adm, "/painel");
  const botao = page.getByRole("button", { name: "Buscar conteúdos, arquivos e categorias…" });
  await botao.focus();

  await page.keyboard.press("Control+k");
  const busca = page.getByRole("dialog", { name: "Buscar no painel" });
  await expect(busca).toBeVisible();
  await expect(busca.getByRole("option", { name: "Visão geral" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(busca).toBeHidden();
  await expect(botao).toBeFocused();

  await botao.click();
  await busca.getByRole("combobox").fill("campanha de saude busca");
  const opcao = busca.getByRole("option", { name: new RegExp(NOTICIA) });
  await expect(opcao).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(opcao).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/painel/conteudos/noticia/${noticia!.id}$`));
});

test("Busca global · o Atendimento só acha as áreas dele, sem conteúdos", async ({ page }) => {
  await consultar(
    (sql) => sql`insert into conteudo (tipo, titulo, autor_id, atualizado_por)
      select 'noticia', ${NOTICIA}, ${pessoas.adm.id}, ${pessoas.adm.id} where not exists (select 1 from conteudo where titulo = ${NOTICIA}) returning id`,
  );
  await entrarComo(page, pessoas.atd, "/painel/agenda");
  await page.keyboard.press("Control+k");
  const busca = page.getByRole("dialog", { name: "Buscar no painel" });
  await busca.getByRole("combobox").fill("campanha de saude busca");
  await expect(busca.getByText("Nada encontrado para “campanha de saude busca”.", { exact: false })).toBeVisible();
  await busca.getByRole("combobox").fill("agen");
  await expect(busca.getByRole("option", { name: "Agenda" })).toBeVisible();
});

test.describe("Visão geral no celular e no tablet", { tag: "@responsivo" }, () => {
  test("sem rolagem lateral, toques de 44 px e a tarefa abre pelo toque na linha", async ({ page, hasTouch }) => {
    await entrarComo(page, pessoas.adm, "/painel", { toque: hasTouch });
    await expect(atencao(page)).toBeVisible();
    await semRolagemLateral(page);
    if (hasTouch) {
      await semAnimacao(page);
      const pequenos = await page.evaluate(alvosDeToquePequenos, RESPONSIVO.alvoDeToque);
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }
    // Sino e busca pelo toque, com alvos de 44 px também dentro do painel lateral.
    await apertar(page.getByRole("button", { name: /^Notificações/ }).locator("visible=true"), hasTouch);
    const painel = page.getByRole("dialog", { name: "Notificações" });
    await expect(painel).toBeVisible();
    await semRolagemLateral(page);
    if (hasTouch) {
      const pequenos = await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: "[role=dialog]" });
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }
    await apertar(painel.getByRole("button", { name: "Fechar" }), hasTouch);
    await apertar(page.getByRole("button", { name: /^Buscar/ }).locator("visible=true"), hasTouch);
    await expect(page.getByRole("dialog", { name: "Buscar no painel" })).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(page.getByRole("list", { name: "Conteúdos por estado" }).getByRole("listitem")).toHaveCount(4);
    await apertar(page.getByRole("list", { name: "Conteúdos por estado" }).getByRole("link").first(), hasTouch);
    await expect(page).toHaveURL(/\/painel\/conteudos\?estado=publicado/);
  });
});
