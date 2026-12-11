import { conferirSessaoDaEquipe, sessaoRecusada } from "@/lib/acesso/sessao-da-equipe";
import { armazenamentoS3, type Armazenamento } from "@/lib/armazenamento";
import { receberEnvio } from "@/lib/midia/rota-envio";
import { pode, SemPermissao } from "@/lib/permissoes";

import { chaveDoArquivoDaFoto, enderecoDaFoto } from "./endereco";
import { ErroPerfil } from "./foto";
import { FOTO_TAMANHO_MAXIMO_BYTES, MENSAGEM_FOTO } from "./limites";
import { trocarFoto } from "./gravar";

const json = (status: number, corpo: unknown) => Response.json(corpo, { status });
const SEM_PERMISSAO = "Você só pode trocar a sua própria foto.";
const NAO_ENCONTRADA = () => new Response("Foto não encontrada.", { status: 404 });

/**
 * POST /api/equipe/foto: a própria pessoa envia a foto de perfil (E78). Fica fora de /painel pelo
 * mesmo motivo do envio da Mídia: a server action aceita só 1 MB e o proxy corta corpos grandes.
 */
export async function tratarEnvioDaFoto(
  request: Request,
  deps: { urlSite: string; armazenamento?: Armazenamento; agora?: Date },
): Promise<Response> {
  const recebido = await receberEnvio(
    request,
    deps,
    { pode: (quem) => pode(quem, "editar", { tipo: "perfil_proprio", pessoaId: quem.id }), recusa: SEM_PERMISSAO },
    { bytes: FOTO_TAMANHO_MAXIMO_BYTES, mensagem: MENSAGEM_FOTO },
  );
  if (recebido instanceof Response) return recebido;

  try {
    const bytes = new Uint8Array(await recebido.arquivo.arrayBuffer());
    const { chave } = await trocarFoto(recebido.quem.id, bytes, { quem: recebido.quem, armazenamento: deps.armazenamento });
    return json(201, { foto: enderecoDaFoto(chave) });
  } catch (erro) {
    if (erro instanceof ErroPerfil) return json(422, { erro: erro.message });
    if (erro instanceof SemPermissao) return json(403, { erro: SEM_PERMISSAO });
    console.error("[perfil] Falha no envio da foto.", erro);
    return json(500, { erro: "Não foi possível enviar a foto agora. Tente de novo em alguns minutos." });
  }
}

/**
 * GET /api/equipe/foto/<arquivo>: só a dona da foto a recebe, porque a foto só aparece no avatar dela
 * (E78). O pode() confere a dona pelo nome do arquivo (`<pessoa>-<aleatório>.webp`); outra pessoa da
 * equipe e o endereço antigo (depois de trocar ou remover) recebem 404, sem dizer se a foto existe.
 */
export async function tratarPedidoDaFoto(
  request: Request,
  arquivo: string,
  deps: { armazenamento?: Armazenamento; agora?: Date } = {},
): Promise<Response> {
  const pessoa = await conferirSessaoDaEquipe(request.headers, deps.agora);
  if (sessaoRecusada(pessoa)) return new Response("Sessão expirada.", { status: 401 });

  const chave = chaveDoArquivoDaFoto(arquivo);
  if (!chave) return NAO_ENCONTRADA();
  const dona = arquivo.slice(0, 36); // o nome já foi conferido: começa pelo id (uuid) da dona
  if (!pode(pessoa.quem, "ver", { tipo: "perfil_proprio", pessoaId: dona })) return NAO_ENCONTRADA();
  // A dona só recebe a foto atual: o endereço antigo some na troca.
  if (pessoa.foto !== enderecoDaFoto(chave)) return NAO_ENCONTRADA();

  const fluxo = await (deps.armazenamento ?? armazenamentoS3).ler(chave);
  if (!fluxo) return NAO_ENCONTRADA();
  return new Response(fluxo, {
    headers: {
      "Content-Type": "image/webp",
      // O nome muda a cada troca: pode ficar no cache do navegador da pessoa, e só no dela.
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
