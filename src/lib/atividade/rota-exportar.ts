import { z } from "zod";

import { conferirSessaoDaEquipe, sessaoRecusada } from "@/lib/acesso/sessao-da-equipe";
import { hojeNaBahia } from "@/lib/agenda/regras";
import { contentDisposition } from "@/lib/armazenamento";
import { SemPermissao } from "@/lib/permissoes";

import { lerFiltros, periodoDoPedido } from "./endereco";
import { exportarAtividade } from "./exportar";

/** O corpo do POST: os filtros do endereço e o período que a tela mostra (o padrão não está no endereço). */
const corpoDoPedido = z.object({ busca: z.record(z.string(), z.string()), periodo: z.unknown() });

const respostaEmTexto = (status: number, mensagem: string) =>
  new Response(mensagem, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "private, no-store" } });

/**
 * POST /painel/atividade/exportar (E73): confere a sessão e `atividade.exportar` no servidor e devolve a planilha,
 * sem guardar. 401 sem sessão; 403 a quem não exporta (o ADM Comunicação); 400 com período inválido ou acima de 366 dias.
 */
export async function tratarExportacaoDaAtividade(request: Request, agora: () => Date = () => new Date()): Promise<Response> {
  const pessoa = await conferirSessaoDaEquipe(request.headers);
  if (sessaoRecusada(pessoa)) return respostaEmTexto(401, "Sua sessão expirou. Entre de novo no painel para exportar.");

  const lido = corpoDoPedido.safeParse(await request.json().catch(() => null));
  const periodo = lido.success ? periodoDoPedido(lido.data.periodo) : null;
  if (!lido.success || !periodo) return respostaEmTexto(400, "Período inválido. Escolha um período de até 366 dias.");

  try {
    const filtros = { ...lerFiltros(lido.data.busca, hojeNaBahia(agora())), periodo };
    const arquivo = await exportarAtividade(pessoa.quem, filtros, agora);
    return new Response(new Uint8Array(arquivo.bytes), {
      status: 200,
      headers: {
        "content-type": arquivo.tipo,
        "content-disposition": contentDisposition({ tipo: "attachment", nome: arquivo.nome }),
        "cache-control": "private, no-store",
      },
    });
  } catch (erro) {
    if (erro instanceof SemPermissao) return respostaEmTexto(403, "Só o Administrador geral exporta a Atividade.");
    throw erro;
  }
}
