import { tratarExportacao } from "@/lib/agenda/relatorio/rota-exportar";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** O “Gerar e baixar” do Exportar dos Relatórios (RF66, E69): o arquivo na hora, sem guardar no servidor. */
export async function POST(request: Request) {
  return tratarExportacao(request);
}
