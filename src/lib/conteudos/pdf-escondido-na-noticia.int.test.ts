import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { agendarDocumento } from "@/lib/documentos/agendar";
import { enviarMidia } from "@/lib/midia/enviar";
import { excluirMidia } from "@/lib/midia/excluir";
import { publicarDocumento } from "@/lib/documentos/publicar";
import type { QuemDaEquipe } from "@/lib/permissoes";
import { filaEmMemoria } from "@/lib/tarefas/fila";
import { armazenamentoEmMemoria } from "@/testes/armazenamento-memoria";
import { pdf as pdfDeTeste } from "@/testes/arquivos/gerar";
import { documentoCompleto, documentoSalvo, pdfEnviado } from "@/testes/documentos";
import { edicaoDe, pessoaDaEquipe, urlDeTeste } from "@/testes/equipe";
import { noticiaCompleta, rascunhoSalvo } from "@/testes/noticias";

import { carregarNoticia } from "./carregar";
import { restaurarVersao } from "./ciclo-de-vida";
import { resolverConflitoNoticia } from "./conflito";
import type { DadosNoticia } from "./dados";
import type { ErroConteudo } from "./erros";
import { salvarEdicaoRapida } from "./edicao-rapida";
import { publicarNoticia } from "./publicar";
import { salvarRascunhoNoticia } from "./salvar";

/** O PDF do editor de documento que ainda não foi ao ar: a Comunicação não o vê na Mídia (E95) nem o anexa (#161, E96). */
const NAO_ESTA = "Um arquivo escolhido não está mais na Mídia. Escolha outro.";

async function rascunhoDeEdital() {
  const adm = await pessoaDaEquipe("ADM");
  const pdf = await pdfEnviado(adm, "edital-nao-assinado.pdf");
  const doc = await documentoSalvo(adm, "edital", await documentoCompleto("edital", adm, { pdfMidiaId: pdf }));
  return { adm, com: await pessoaDaEquipe("COM"), pdf, docId: doc.id };
}

const comAnexo = (dados: DadosNoticia, midiaId: string): DadosNoticia => ({
  ...dados,
  links: [...dados.links, { tipo: "anexo", titulo: "Edital", url: null, midiaId, visivel: true }],
});
const semAnexos = (dados: DadosNoticia): DadosNoticia => ({ ...dados, links: [] });

async function salvar(quem: QuemDaEquipe, id: string, dados: DadosNoticia) {
  const revisaoBase = (await carregarNoticia(id, { quem }))!.revisao;
  return salvarRascunhoNoticia({ id, revisaoBase, dados }, edicaoDe(quem));
}
async function publicar(quem: QuemDaEquipe, id: string) {
  const revisaoBase = (await carregarNoticia(id, { quem }))!.revisao;
  return publicarNoticia({ id, revisaoBase }, { quem, fila: filaEmMemoria().fila });
}
const deps = (quem: QuemDaEquipe) => ({ quem, fila: filaEmMemoria().fila, agora: new Date(), urlDoArquivo: urlDeTeste });

describe("Comunicação e o PDF de documento que não foi ao ar (RN12, E96)", () => {
  it("não cria notícia com ele", async () => {
    const { com, pdf } = await rascunhoDeEdital();
    await expect(rascunhoSalvo(com, comAnexo(await noticiaCompleta(), pdf))).rejects.toMatchObject({ message: NAO_ESTA });
  });

  it("não põe numa notícia que já existe: nem como anexo, nem como capa, nem no corpo", async () => {
    const { com, pdf } = await rascunhoDeEdital();
    const { id } = await rascunhoSalvo(com, await noticiaCompleta());
    const base = await noticiaCompleta();
    const tentativas: DadosNoticia[] = [
      comAnexo(base, pdf),
      { ...base, capaMidiaId: pdf, capaAlt: "Capa" },
      { ...base, corpo: { type: "doc", content: [{ type: "image", attrs: { midiaId: pdf, src: "x", alt: "x", title: "" } }] } },
    ];
    for (const dados of tentativas) {
      await expect(salvar(com, id, dados)).rejects.toMatchObject({ message: NAO_ESTA });
    }
  });

  it("não põe pelo “ficar com a minha” do conflito", async () => {
    const { com, pdf } = await rascunhoDeEdital();
    const { id } = await rascunhoSalvo(com, await noticiaCompleta());
    const revisaoServidor = (await carregarNoticia(id, { quem: com }))!.revisao;
    await expect(
      resolverConflitoNoticia({ id, escolha: "minha", revisaoServidor, dados: comAnexo(await noticiaCompleta(), pdf) }, edicaoDe(com)),
    ).rejects.toMatchObject({ message: NAO_ESTA });
  });

  it("com o documento só agendado, continua recusado; depois que ele vai ao ar, o mesmo PDF passa", async () => {
    const { adm, com, pdf, docId } = await rascunhoDeEdital();
    await agendarDocumento({ id: docId, revisaoBase: 1, para: new Date(Date.now() + 86_400_000), confirmoOficial: true }, { quem: adm, fila: filaEmMemoria().fila });
    await expect(rascunhoSalvo(com, comAnexo(await noticiaCompleta(), pdf))).rejects.toMatchObject({ message: NAO_ESTA });

    const outro = await rascunhoDeEdital();
    await publicarDocumento({ id: outro.docId, revisaoBase: 1, confirmoOficial: true }, { quem: outro.adm });
    expect((await rascunhoSalvo(com, comAnexo(await noticiaCompleta(), outro.pdf))).tipo).toBe("salvo");
  });

  it("a recusa é igual à de um arquivo que não existe: mesmo código, mensagem e campo", async () => {
    const { com, pdf } = await rascunhoDeEdital();
    const { id } = await rascunhoSalvo(com, await noticiaCompleta());
    const recusa = async (midiaId: string) => {
      const erro = (await salvar(com, id, comAnexo(await noticiaCompleta(), midiaId)).catch((e: unknown) => e)) as ErroConteudo;
      return { codigo: erro.codigo, mensagem: erro.message, campo: erro.campo };
    };
    expect(await recusa(pdf)).toEqual(await recusa(randomUUID()));
    expect(await recusa(pdf)).toEqual({ codigo: "invalido", mensagem: NAO_ESTA, campo: "midia" });
  });

  it("ADM e ADM Comunicação anexam", async () => {
    const { pdf } = await rascunhoDeEdital();
    for (const quem of [await pessoaDaEquipe("ADM"), await pessoaDaEquipe("ADM_COM")]) {
      expect((await rascunhoSalvo(quem, comAnexo(await noticiaCompleta(), pdf))).tipo).toBe("salvo");
    }
  });
});

describe("Notícia que já tinha o PDF, anexado por um ADM (E96)", () => {
  it("a Comunicação edita pelo editor e pela edição rápida, e publica com ele", async () => {
    const { adm, com, pdf } = await rascunhoDeEdital();
    const { id } = await rascunhoSalvo(adm, comAnexo(await noticiaCompleta(), pdf));

    expect((await salvar(com, id, comAnexo(await noticiaCompleta({ lide: "Lide mudado pela Comunicação." }), pdf))).tipo).toBe("salvo");
    const revisaoBase = (await carregarNoticia(id, { quem: com }))!.revisao;
    const rapida = await salvarEdicaoRapida(
      { id, revisaoBase, titulo: "Manchete da edição rápida", categoriaId: (await carregarNoticia(id, { quem: com }))!.dados.categoriaId, situacao: "rascunho", para: null },
      deps(com),
    );
    expect(rapida.tipo).toBe("salva");
    // Consequência aceita: quem respondeu pelo PDF foi o ADM que anexou.
    expect((await publicar(com, id)).tipo).toBe("publicada");
  });

  it("depois que o ADM tira o anexo do rascunho e publica, a Comunicação não põe de volta", async () => {
    const { adm, com, pdf } = await rascunhoDeEdital();
    const { id } = await rascunhoSalvo(adm, comAnexo(await noticiaCompleta(), pdf));
    await publicar(adm, id);
    await salvar(adm, id, semAnexos(await noticiaCompleta()));
    // Ainda está na versão no ar: a Comunicação pode deixá-lo.
    expect((await salvar(com, id, comAnexo(await noticiaCompleta(), pdf))).tipo).toBe("salvo");

    await salvar(adm, id, semAnexos(await noticiaCompleta()));
    await publicar(adm, id);
    await expect(salvar(com, id, comAnexo(await noticiaCompleta(), pdf))).rejects.toMatchObject({ message: NAO_ESTA });
  });

  it("se o ADM tira o anexo enquanto a Comunicação edita, ela recebe o conflito; a versão dela é recusada e a do servidor fica", async () => {
    const { adm, com, pdf } = await rascunhoDeEdital();
    const { id } = await rascunhoSalvo(adm, comAnexo(await noticiaCompleta(), pdf));
    const revisaoDaCom = (await carregarNoticia(id, { quem: com }))!.revisao;
    await salvar(adm, id, semAnexos(await noticiaCompleta()));

    const daCom = comAnexo(await noticiaCompleta({ lide: "Versão da Comunicação." }), pdf);
    const r = await salvarRascunhoNoticia({ id, revisaoBase: revisaoDaCom, dados: daCom }, edicaoDe(com));
    expect(r.tipo).toBe("conflito");
    if (r.tipo !== "conflito") return;

    await expect(
      resolverConflitoNoticia({ id, escolha: "minha", revisaoServidor: r.servidor.revisao, dados: daCom }, edicaoDe(com)),
    ).rejects.toMatchObject({ message: NAO_ESTA });
    const doServidor = await resolverConflitoNoticia({ id, escolha: "servidor", revisaoServidor: r.servidor.revisao, dados: r.servidor.dados }, edicaoDe(com));
    expect(doServidor.tipo).toBe("salvo");
  });
});

describe("Restaurar versão com o PDF que não foi ao ar (E96)", () => {
  async function versaoComPdf() {
    const { adm, com, pdf } = await rascunhoDeEdital();
    const { id } = await rascunhoSalvo(adm, comAnexo(await noticiaCompleta(), pdf));
    await publicar(adm, id); // versão 1, com o PDF
    await salvar(adm, id, semAnexos(await noticiaCompleta()));
    await publicar(adm, id); // versão 2, sem
    return { adm, com, id };
  }
  const restaurar = async (quem: QuemDaEquipe, id: string) =>
    restaurarVersao({ id, versao: 1, revisaoBase: (await carregarNoticia(id, { quem }))!.revisao }, edicaoDe(quem));

  it("a Comunicação é recusada, com uma mensagem que não diz que o arquivo foi excluído", async () => {
    const { com, id } = await versaoComPdf();
    await expect(restaurar(com, id)).rejects.toMatchObject({
      message: "Esta versão tem um PDF de documento que ainda não foi publicado. Só um administrador pode restaurá-la.",
    });
  });

  it("o ADM restaura", async () => {
    const { adm, id } = await versaoComPdf();
    expect((await restaurar(adm, id)).tipo).toBe("restaurada");
  });

  it("arquivo que saiu da Mídia continua recusado para todos, com a mensagem de excluído", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const armazenamento = armazenamentoEmMemoria();
    const avulso = (await enviarMidia({ bytes: await pdfDeTeste(1), nome: "avulso.pdf" }, { quem: adm, armazenamento: armazenamento.armazenamento })).id;
    const { id } = await rascunhoSalvo(adm, comAnexo(await noticiaCompleta(), avulso));
    await publicar(adm, id);
    await salvar(adm, id, semAnexos(await noticiaCompleta()));
    await publicar(adm, id);
    await excluirMidia(avulso, { quem: adm, ...armazenamento });
    await expect(restaurar(adm, id)).rejects.toMatchObject({ message: "Esta versão usa um arquivo que já foi excluído da Mídia. Não dá para restaurá-la." });
  });
});
