// Hook PreToolUse (Bash): confere o projeto antes de um `git commit`.
// Barra o commit (exit 2, erro curto no stderr) se:
// - tsconfig.json estiver alterado no stage (o next dev mexe nele sozinho);
// - existir a pasta .next-dev-aviso/ (deixada pelo lançador do next dev);
// - pnpm lint ou pnpm typecheck falhar.
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

let comando = "";
try {
  const entrada = JSON.parse(readFileSync(0, "utf8"));
  comando = entrada?.tool_input?.command ?? "";
} catch {
  process.exit(0);
}

// Só quando `git commit` é o comando (no início ou depois de &&, ||, ; ou quebra de linha),
// e não quando o texto aparece dentro de um echo ou de uma mensagem.
const ehCommit = /(^|[;&|\n])\s*git(\s+-C\s+\S+)?\s+commit\b/.test(comando);
if (!ehCommit) process.exit(0);

const raiz = process.env.CLAUDE_PROJECT_DIR || process.cwd();

function barrar(mensagem) {
  process.stderr.write(`Commit barrado: ${mensagem}\n`);
  process.exit(2);
}

function rodar(cmd) {
  return execSync(cmd, { cwd: raiz, encoding: "utf8", stdio: "pipe" });
}

const noStage = rodar("git diff --cached --name-only").split(/\r?\n/);
if (noStage.includes("tsconfig.json")) {
  barrar(
    "tsconfig.json alterado no stage. Se foi o next dev, desfaça com git restore --staged tsconfig.json && git checkout -- tsconfig.json.",
  );
}

if (existsSync(join(raiz, ".next-dev-aviso"))) {
  barrar("existe a pasta .next-dev-aviso/. Apague com rm -rf .next-dev-aviso.");
}

for (const script of ["lint", "typecheck"]) {
  try {
    rodar(`pnpm ${script}`);
  } catch (erro) {
    const saida = `${erro.stdout ?? ""}${erro.stderr ?? ""}`
      .split(/\r?\n/)
      .filter((linha) => linha.trim() && !linha.startsWith(">"))
      .slice(-20)
      .join("\n");
    barrar(`pnpm ${script} falhou.\n${saida}`);
  }
}

process.exit(0);
