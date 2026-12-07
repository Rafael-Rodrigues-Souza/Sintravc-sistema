import type { NextConfig } from "next";

// Raiz fixa no próprio projeto. Sem isso, um package-lock.json numa pasta acima
// (ex.: C:\Users\<nome>) faz o Next vigiar a pasta do usuário inteira, e qualquer
// arquivo gravado ali (logs, por exemplo) recarrega a página sem parar.
const raiz = __dirname;

const nextConfig: NextConfig = {
  output: "standalone",
  // Os testes de ponta a ponta compilam em outra pasta, para não atrapalhar o pnpm dev.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  outputFileTracingRoot: raiz,
  turbopack: { root: raiz },
  // A fila de tarefas (E44) roda no Node, sem passar pelo empacotador.
  serverExternalPackages: ["pg-boss"],
  // A barra do fim é tirada no src/proxy.ts, depois de procurar o endereço antigo: assim
  // "/antiga/" vai ao destino com um 301 só, sem o 308 do Next antes (E75).
  skipTrailingSlashRedirect: true,
  experimental: {
    // forbidden() e a tela 403 do painel (N1).
    authInterrupts: true,
  },
};

export default nextConfig;
