import { lerEnvSite } from "@/lib/env";
import { tratarEnvioDaFoto } from "@/lib/perfil/rota-foto";

export const dynamic = "force-dynamic";
// sharp e o decodificador de HEIC precisam do Node (não rodam no Edge).
export const runtime = "nodejs";

/** Envio da foto de perfil pela própria pessoa (E78). Toda a regra fica em tratarEnvioDaFoto. */
export async function POST(request: Request) {
  return tratarEnvioDaFoto(request, { urlSite: lerEnvSite().URL_SITE });
}
