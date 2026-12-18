import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * O que vai para o navegador no site (#101, E87). Começa pelas páginas e layouts de `src/app/(site)` (e pelo
 * layout raiz, que também envolve o site), atravessa os arquivos de servidor até os `"use client"` e, deles em
 * diante, segue tudo o que o navegador recebe. Falha se chegar a uma biblioteca que só serve ao servidor ou
 * ao painel. `import type`, `export type` e o que só traz tipos não contam, e um arquivo `"use server"` não é
 * atravessado: nada disso vai para o navegador.
 *
 * shortcut: lê as importações pelo texto (sem compilar); uma importação escrita de um jeito raro pode escapar,
 * mas nunca dá alarme falso. Se escapar, trocar pelo grafo do próprio build.
 */

const RAIZ = path.resolve(__dirname, "../../..");
const SRC = path.join(RAIZ, "src");

/** O que não pode chegar ao navegador do site, com o motivo. */
const PROIBIDOS: { nome: string; pega: (pacote: string, nomes: string[]) => boolean }[] = [
  { nome: "zod (validação do servidor)", pega: (p) => p === "zod" || p.startsWith("zod/") },
  {
    nome: "DropdownMenu do radix-ui (menu da conta do painel)",
    // `import * as R from "radix-ui"` traz tudo, o menu junto.
    pega: (p, nomes) => (p === "radix-ui" && (nomes.includes("DropdownMenu") || nomes.includes("*"))) || p === "@radix-ui/react-dropdown-menu",
  },
];

type Importacao = { de: string; nomes: string[] };

/** As importações e reexportações que levam código (não só tipos). */
function importacoes(texto: string): Importacao[] {
  const saida: Importacao[] = [];
  // `import x, { a, type B } from "y"`, `import * as x from "y"`, `export { a } from "y"`, `export * from "y"`.
  // A lista não tem `(`, `=` nem `;`: assim `export function f(` e `export const x =` não entram.
  const comFrom = /^[ \t]*(import|export)\s+(type\s+)?([\w*${}\s,]*?)\s*from\s*["']([^"']+)["']/gm;
  for (const m of texto.matchAll(comFrom)) {
    if (m[2]) continue;
    const lista = m[3]!;
    const chaves = /\{([^}]*)\}/.exec(lista);
    const dentro = chaves ? chaves[1]!.split(",").map((s) => s.trim()).filter(Boolean) : [];
    const fora = lista.replace(/\{[^}]*\}/, "").split(",").map((s) => s.trim()).filter(Boolean);
    // Só tipos entre as chaves e nada fora delas: não vai para o navegador.
    if (dentro.length > 0 && fora.length === 0 && dentro.every((s) => s.startsWith("type "))) continue;
    const nomes = dentro.filter((s) => !s.startsWith("type ")).map((s) => s.split(/\s+as\s+/)[0]!.trim());
    if (fora.some((s) => s.startsWith("*"))) nomes.push("*");
    saida.push({ de: m[4]!, nomes });
  }
  for (const m of texto.matchAll(/^[ \t]*import\s*["']([^"']+)["']/gm)) saida.push({ de: m[1]!, nomes: [] });
  for (const m of texto.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)) saida.push({ de: m[1]!, nomes: [] });
  return saida;
}

/** `"use client"` ou `"use server"` no começo do arquivo (depois de comentários). */
function diretiva(texto: string): "client" | "server" | null {
  const m = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["']use (client|server)["']/.exec(texto);
  return (m?.[1] as "client" | "server" | undefined) ?? null;
}

function resolver(origem: string, especificador: string): string | null {
  let base: string;
  if (especificador.startsWith("@/")) base = path.join(SRC, especificador.slice(2));
  else if (especificador.startsWith(".")) base = path.resolve(path.dirname(origem), especificador);
  else return null;
  for (const fim of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const arquivo = base + fim;
    if (existsSync(arquivo) && statSync(arquivo).isFile()) return arquivo;
  }
  return null;
}

function arquivosDeEntrada(): string[] {
  const pasta = path.join(SRC, "app", "(site)");
  const saida = [path.join(SRC, "app", "layout.tsx")];
  const andar = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) andar(p);
      else if (/^(page|layout|error|not-found|loading|template|default)\.tsx?$/.test(e.name)) saida.push(p);
    }
  };
  andar(pasta);
  return saida;
}

/** Cada caminho, do começo do site até o proibido, que o navegador recebe. */
function caminhosProibidos(): string[] {
  const lerCache = new Map<string, string>();
  const ler = (f: string) => lerCache.get(f) ?? (lerCache.set(f, readFileSync(f, "utf8")), lerCache.get(f)!);
  const nome = (f: string) => path.relative(RAIZ, f).replaceAll("\\", "/");
  const achados = new Set<string>();
  // `noNavegador`: já passou por um "use client"; daí em diante tudo vai para o navegador.
  const fila: { arquivo: string; noNavegador: boolean; caminho: string[] }[] = arquivosDeEntrada().map((arquivo) => ({
    arquivo,
    noNavegador: false,
    caminho: [],
  }));
  const vistos = new Set<string>();
  while (fila.length > 0) {
    const { arquivo, caminho, ...resto } = fila.shift()!;
    const texto = ler(arquivo);
    const quem = diretiva(texto);
    if (quem === "server") continue;
    const noNavegador = resto.noNavegador || quem === "client";
    const chave = `${arquivo}|${noNavegador}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const aqui = [...caminho, nome(arquivo)];
    for (const { de, nomes } of importacoes(texto)) {
      const proximo = resolver(arquivo, de);
      if (proximo) {
        fila.push({ arquivo: proximo, noNavegador, caminho: aqui });
        continue;
      }
      if (!noNavegador) continue;
      for (const proibido of PROIBIDOS) if (proibido.pega(de, nomes)) achados.add(`${proibido.nome}: ${aqui.join(" > ")} > ${de}`);
    }
  }
  return [...achados].sort();
}

describe("JavaScript do site (#101)", () => {
  it("lê importações de código e ignora as que só trazem tipos", () => {
    const texto = [
      `import { a, type B } from "um";`,
      `import type { C } from "dois";`,
      `import { type D } from "tres";`,
      `export type { E } from "quatro";`,
      `export * from "cinco";`,
      `export { F as G } from "seis";`,
      `import {\n  H,\n  type I,\n} from "sete";`,
      `import "oito.css";`,
      `export function nove() { return "from \\"x\\""; }`,
      `const dez = await import("dez");`,
      `import * as Onze from "onze";`,
    ].join("\n");
    expect(importacoes(texto)).toEqual([
      { de: "um", nomes: ["a"] },
      { de: "cinco", nomes: ["*"] },
      { de: "seis", nomes: ["F"] },
      { de: "sete", nomes: ["H"] },
      { de: "onze", nomes: ["*"] },
      { de: "oito.css", nomes: [] },
      { de: "dez", nomes: [] },
    ]);
  });

  it("reconhece a diretiva depois de comentários", () => {
    expect(diretiva(`// nota\n"use client";\nimport x from "y";`)).toBe("client");
    expect(diretiva(`/**\n * nota\n */\n'use server';`)).toBe("server");
    expect(diretiva(`import x from "y";\n"use client";`)).toBeNull();
  });

  it("nada do que o navegador recebe no site chega ao zod nem ao menu suspenso do painel", () => {
    expect(caminhosProibidos()).toEqual([]);
  });
});
