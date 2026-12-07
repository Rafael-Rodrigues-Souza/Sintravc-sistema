/** O nome do arquivo que o servidor mandou (filename* em UTF-8, ou o filename simples). */
function nomeDoArquivo(disposicao: string | null, reserva: string): string {
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposicao ?? "");
  if (utf8) return decodeURIComponent(utf8[1]!);
  return /filename="([^"]+)"/i.exec(disposicao ?? "")?.[1] ?? reserva;
}

/**
 * Baixa no navegador o arquivo de uma resposta do servidor (os Exportar dos Relatórios e da Atividade) e devolve
 * o nome com que foi salvo. Só no navegador.
 */
export async function baixarDaResposta(resposta: Response, reserva: string): Promise<string> {
  const nome = nomeDoArquivo(resposta.headers.get("content-disposition"), reserva);
  const url = URL.createObjectURL(await resposta.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return nome;
}
