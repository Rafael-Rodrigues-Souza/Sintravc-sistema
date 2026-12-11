import { tratarPedidoDaFoto } from "@/lib/perfil/rota-foto";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** A foto de perfil, só para a dona (E78). Toda a regra fica em tratarPedidoDaFoto. */
export async function GET(request: Request, { params }: { params: Promise<{ arquivo: string }> }) {
  return tratarPedidoDaFoto(request, (await params).arquivo);
}
