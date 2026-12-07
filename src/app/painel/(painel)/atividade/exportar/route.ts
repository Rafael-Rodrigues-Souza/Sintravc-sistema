import { tratarExportacaoDaAtividade } from "@/lib/atividade/rota-exportar";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** O Exportar da Atividade (E73): a planilha na hora, sem guardar no servidor. */
export async function POST(request: Request) {
  return tratarExportacaoDaAtividade(request);
}
