import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { RESPONSIVO } from "../playwright.config";
import type { PessoaDeTeste } from "../src/lib/acesso/pessoas-de-teste";
import { alvosDeToquePequenos } from "./alvo-de-toque";
import { diaNaBahiaDaquiA, publicarDocumentoPelaTela } from "./documentos";
import { apertar } from "./entrar";
import { cadastrarParceiroPelaTela, limparBeneficios, prepararBeneficios } from "./parceiros";
import { consultar } from "./radio";
import { entrarComo, semAnimacao, semRolagemLateral, telaEstreita } from "./responsivo";

// Perfis ADM Comunicação e ADM Atendimento (issue #80, E65), pela tela, como cada pessoa usaria.
// O banco só é lido para conferir o resultado e para apagar o que o teste criou (os PDFs enviados
// à Mídia saem no fim: o midia.spec começa com a Mídia vazia).

const pessoas = JSON.parse(readFileSync("e2e/.dados/pessoas.json", "utf8")) as Record<"adm" | "admCom" | "admAtd", PessoaDeTeste>;

const PREFIXO_PDF = "perfis-e2e-";

const menuLateral = (page: Page) => page.getByRole("navigation", { name: "Menu do painel" });
const barra = (page: Page) => page.getByRole("navigation", { name: "Navegação do painel" });
const folhaMais = (page: Page) => page.getByRole("dialog", { name: "Mais" });

/** Os nomes das áreas no menu lateral, sem os atalhos que não são áreas. */
async function areasDoMenu(page: Page) {
  const nomes = await menuLateral(page).getByRole("link").allInnerTexts();
  return nomes.map((n) => n.trim()).filter((n) => !["Criar conteúdo", "Ver site público", ""].includes(n));
}

async function esperar403(page: Page, endereco: string, perfil: string, area: string) {
  const resposta = await page.goto(endereco);
  expect(resposta?.status(), `${endereco} responde 403`).toBe(403);
  await expect(page.getByRole("heading", { name: "Você não tem acesso a esta área" })).toBeVisible();
  await expect(page.getByText(`Seu perfil (${perfil}) não abre ${area}.`)).toBeVisible();
}

async function apagarDocumentos(ids: string[]) {
  for (const id of ids) await consultar((sql) => sql`delete from conteudo where id = ${id} returning id`);
  await consultar((sql) => sql`delete from midia_uso where midia_id in (select id from midia where nome_arquivo like ${`${PREFIXO_PDF}%`}) returning midia_id`);
  await consultar((sql) => sql`delete from midia where nome_arquivo like ${`${PREFIXO_PDF}%`} returning id`);
}

test.describe("ADM Comunicação (E65)", () => {
  test("vê Benefícios, Atividade e Configurações, sem Equipe; o servidor nega Equipe (403)", async ({ page }) => {
    await entrarComo(page, pessoas.admCom, "/painel");

    expect(await areasDoMenu(page)).toEqual([
      "Visão geral",
      "Conteúdos",
      "Comunicados",
      "Rádio Chofer",
      "Página inicial",
      "Benefícios",
      "Mídia",
      "Atividade",
      "Configurações",
    ]);
    await expect(menuLateral(page)).toContainText("ADM Comunicação");

    // Atividade e Configurações abrem (as telas chegam na #22 e na #20).
    for (const [endereco, titulo] of [
      ["/painel/atividade", "Atividade"],
      ["/painel/configuracoes", "Configurações"],
    ] as const) {
      const resposta = await page.goto(endereco);
      expect(resposta?.status(), `${endereco} abre`).toBe(200);
      await expect(page).toHaveTitle(new RegExp(titulo));
    }

    await esperar403(page, "/painel/equipe", "ADM Comunicação", "Equipe e perfis");
  });

  test("publica um edital e um acordo pelo editor, com a confirmação oficial", async ({ page }) => {
    const ids: string[] = [];
    try {
      await entrarComo(page, pessoas.admCom, "/painel/conteudos");
      ids.push(
        await publicarDocumentoPelaTela(page, {
          tipo: "edital",
          titulo: "Edital de convocação · Perfis e2e",
          numero: "Edital nº 080/2026",
          subtipo: "Convocação",
          categoria: "Assembleias",
          resumo: "Convoca a categoria para a assembleia.",
          pdf: { nome: `${PREFIXO_PDF}edital.pdf`, linhas: ["EDITAL DE CONVOCACAO"] },
          prazo: { dia: diaNaBahiaDaquiA(5), hora: "19:00" },
        }),
      );
      ids.push(
        await publicarDocumentoPelaTela(page, {
          tipo: "acordo",
          titulo: "Acordo coletivo · Perfis e2e",
          numero: "ACT 080/2026",
          subtipo: "ACT · Acordo coletivo de trabalho",
          categoria: "Acordos e convenções",
          resumo: "Reajuste e cláusulas sociais.",
          pdf: { nome: `${PREFIXO_PDF}acordo.pdf`, linhas: ["ACORDO COLETIVO DE TRABALHO"] },
          vigencia: { inicio: diaNaBahiaDaquiA(-10), fim: diaNaBahiaDaquiA(355) },
          abrangencia: "Transporte coletivo urbano",
          partes: "SINTRAVC e empresa de transporte",
        }),
      );

      const linhas = await consultar((sql) => sql<{ estado: string; confirmou: string }[]>`
        select c.estado, p.nome as confirmou
        from conteudo c join documento d on d.conteudo_id = c.id join pessoa_equipe p on p.id = d.confirmado_oficial_por
        where c.id in ${sql(ids)} order by c.id`);
      expect(linhas).toEqual([
        { estado: "publicado", confirmou: "Renata Alves" },
        { estado: "publicado", confirmou: "Renata Alves" },
      ]);
    } finally {
      await apagarDocumentos(ids);
    }
  });

  test.describe("Benefícios", () => {
    test.beforeEach(prepararBeneficios);
    test.afterAll(limparBeneficios);

    test("cadastra e publica um parceiro", async ({ page }) => {
      await entrarComo(page, pessoas.admCom, "/painel/beneficios");
      await cadastrarParceiroPelaTela(page, { nome: "Padaria Perfis", desconto: "10" });
      await expect(page.getByText("Parceiro publicado: já está na página Benefícios")).toBeVisible();

      const [parceiro] = await consultar((sql) => sql<{ estado: string; criou: string }[]>`
        select p.estado, e.nome as criou from parceiro p join pessoa_equipe e on e.id = p.criado_por where p.nome = 'Padaria Perfis'`);
      expect(parceiro).toEqual({ estado: "publicado", criou: "Renata Alves" });
    });
  });
});

test("E65 · ADM Atendimento: o servidor nega conteúdo, Benefícios, Configurações, Equipe e Atividade (403)", async ({ page }) => {
  // Na Fase 1, o ADM Atendimento tem a Agenda (E67) e Serviços (E66); Relatórios chegam com a #84.
  await entrarComo(page, pessoas.admAtd, "/painel");
  await expect(page).toHaveURL(/\/painel\/agenda$/);
  expect(await areasDoMenu(page)).toEqual(["Agendamentos", "Serviços"]);

  for (const [endereco, area] of [
    ["/painel/conteudos", "Conteúdos"],
    ["/painel/comunicados", "Comunicados"],
    ["/painel/radio", "Rádio Chofer"],
    ["/painel/pagina-inicial", "Página inicial"],
    ["/painel/midia", "Mídia"],
    ["/painel/beneficios", "Benefícios"],
    ["/painel/configuracoes", "Configurações"],
    ["/painel/equipe", "Equipe e perfis"],
    ["/painel/atividade", "Atividade"],
  ] as const) {
    await esperar403(page, endereco, "ADM Atendimento", area);
  }
});

test("CA-US29.3 · o ADM convida um ADM Comunicação escolhendo o perfil pelo teclado", async ({ page }) => {
  const email = `renata.${Date.now()}@sintravc.local`;
  await entrarComo(page, pessoas.adm, "/painel/equipe");
  await page.getByRole("button", { name: "Convidar pessoa" }).click();
  const modal = page.getByRole("dialog", { name: "Convidar pessoa" });

  await modal.getByLabel("Nome *").fill("Renata Convidada");
  await modal.getByLabel("E-mail de trabalho *").fill(email);
  // Tab entra no grupo de perfis; a seta escolhe o próximo, como o leitor de tela anuncia.
  await page.keyboard.press("Tab");
  await expect(modal.getByRole("radio", { name: /^Administrador geral/ })).toBeFocused();
  // O Radix move o foco depois do keydown e só marca se a seta ainda estiver apertada, como na mão
  // de uma pessoa: por isso down e up, e não press (que solta antes de o foco andar).
  await page.keyboard.down("ArrowDown");
  const admCom = modal.getByRole("radio", { name: /^ADM Comunicação/ });
  await expect(admCom).toBeFocused();
  await expect(admCom).toBeChecked();
  await page.keyboard.up("ArrowDown");
  await expect(admCom).toHaveAccessibleName(/Benefícios, configurações do site e categorias/);
  await modal.getByRole("button", { name: "Enviar convite" }).click();

  await expect(page.getByText(`Convite enviado para ${email}.`)).toBeVisible();
  const linha = page.getByRole("row").filter({ hasText: "Renata Convidada" });
  await expect(linha).toContainText("ADM Comunicação");
  await expect(linha).toContainText("Pendente");
});

test.describe("Perfis de administração no celular e no tablet", { tag: "@responsivo" }, () => {
  test("ADM Comunicação: Benefícios, Atividade e Configurações no menu, sem Equipe", async ({ page, hasTouch }) => {
    await entrarComo(page, pessoas.admCom, "/painel", { toque: hasTouch });
    if (telaEstreita(page)) {
      await apertar(barra(page).getByRole("button", { name: "Mais" }), hasTouch);
      const mais = folhaMais(page);
      await expect(mais).toBeVisible();
      for (const area of ["Benefícios", "Atividade", "Configurações"]) {
        await expect(mais.getByRole("link", { name: area })).toBeVisible();
      }
      await expect(mais.getByRole("link", { name: "Equipe e perfis" })).toHaveCount(0);
      await expect(mais).toContainText("ADM Comunicação");
    } else {
      expect(await areasDoMenu(page)).toContain("Configurações");
      expect(await areasDoMenu(page)).not.toContain("Equipe e perfis");
    }
    await semRolagemLateral(page);
  });

  test("Convidar pessoa com os cinco perfis cabe na tela, com alvos de toque", async ({ page, hasTouch }) => {
    await entrarComo(page, pessoas.adm, "/painel/equipe", { toque: hasTouch });
    await apertar(page.getByRole("button", { name: "Convidar pessoa" }), hasTouch);
    const modal = page.getByRole("dialog", { name: "Convidar pessoa" });
    await expect(modal.getByRole("radio")).toHaveCount(5);
    await apertar(modal.getByText("ADM Comunicação", { exact: true }), hasTouch);
    await expect(modal.getByRole("radio", { name: /^ADM Comunicação/ })).toBeChecked();
    await semRolagemLateral(page);
    if (hasTouch) {
      await semAnimacao(page);
      const pequenos = await page.evaluate(alvosDeToquePequenos, { minimo: RESPONSIVO.alvoDeToque, dentro: '[role="dialog"]' });
      expect(pequenos.map((p) => `${p.alvo} · ${p.tamanho}`)).toEqual([]);
    }
  });
});
