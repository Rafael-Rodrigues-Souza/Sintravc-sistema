import { z } from "zod";

import { conferirSessaoDaEquipe, sessaoRecusada } from "@/lib/acesso/sessao-da-equipe";
import { contentDisposition } from "@/lib/armazenamento";
import { SemPermissao } from "@/lib/permissoes";

import { hojeNaBahia } from "../regras";
import { ServicoNaoEncontrado } from "./dados";
import { exportarRelatorio, PedidoDeExportacaoInvalido } from "./exportar";
import { lerPeriodo } from "./periodo";
import { FORMATOS, SECOES } from "./tipos";

/** O corpo do POST: o período como na URL da tela, o serviço, o formato e as seções marcadas. */
const corpoDoPedido = z.object({
  periodo: z.object({ periodo: z.string().optional(), ref: z.string().optional(), de: z.string().optional(), ate: z.string().optional() }),
  servico: z.string().max(64).optional(),
  formato: z.enum(FORMATOS),
  secoes: z.array(z.enum(SECOES)).min(1).max(SECOES.length),
});

const respostaEmTexto = (status: number, mensagem: string) =>
  new Response(mensagem, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "private, no-store" } });

/**
 * POST /painel/agenda/relatorios/exportar (RF66, E69): confere a sessão e a matriz `relatorio.exportar` no
 * servidor e devolve o arquivo para baixar, sem guardar no servidor. 401 sem sessão; 403 a quem não pode
 * exportar os serviços pedidos; 400 com pedido sem seção.
 */
export async function tratarExportacao(request: Request, agora: () => Date = () => new Date()): Promise<Response> {
  const pessoa = await conferirSessaoDaEquipe(request.headers);
  if (sessaoRecusada(pessoa)) return respostaEmTexto(401, "Sua sessão expirou. Entre de novo no painel para exportar.");

  const lido = corpoDoPedido.safeParse(await request.json().catch(() => null));
  if (!lido.success) return respostaEmTexto(400, "Pedido inválido. Escolha o formato e pelo menos uma seção.");
  const { periodo, servico, formato, secoes } = lido.data;

  try {
    const arquivo = await exportarRelatorio(
      { periodo: lerPeriodo(periodo, hojeNaBahia(agora())), servico: servico || undefined, formato, secoes },
      { quem: pessoa.quem, agora },
    );
    return new Response(new Uint8Array(arquivo.bytes), {
      status: 200,
      headers: {
        "content-type": arquivo.tipo,
        "content-disposition": contentDisposition({ tipo: "attachment", nome: arquivo.nome }),
        "cache-control": "private, no-store",
      },
    });
  } catch (erro) {
    if (erro instanceof SemPermissao) return respostaEmTexto(403, "Você só pode exportar os relatórios dos serviços pelos quais é responsável.");
    if (erro instanceof ServicoNaoEncontrado) return respostaEmTexto(404, "Serviço não encontrado.");
    if (erro instanceof PedidoDeExportacaoInvalido) return respostaEmTexto(400, erro.message);
    throw erro;
  }
}
