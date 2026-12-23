import "./carregar-env";

import { aplicarMigracoes } from "@/lib/db/migrar";
import { lerEnvBanco, lerEnvBancoAdmin } from "@/lib/env";

async function main() {
  await aplicarMigracoes(lerEnvBancoAdmin().DATABASE_URL_ADMIN, lerEnvBanco().DATABASE_URL);
}

main()
  .then(() => console.log("Migrações aplicadas."))
  .catch((erro: unknown) => {
    console.error("Falha ao aplicar as migrações:", erro instanceof Error ? erro.message : erro);
    process.exit(1);
  });
