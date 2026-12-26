import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { agendarDocumento } from "@/lib/documentos/agendar";
import { publicarDocumento } from "@/lib/documentos/publicar";
import { filaEmMemoria } from "@/lib/tarefas/fila";
import { armazenamentoEmMemoria } from "@/testes/armazenamento-memoria";
import { pdf } from "@/testes/arquivos/gerar";
import { documentoCompleto, documentoSalvo, pdfEnviado } from "@/testes/documentos";
import { pessoaDaEquipe } from "@/testes/equipe";
import { sessaoDe } from "@/testes/sessao";

import { salvarDetalhesMidia } from "./detalhes";
import { enviarMidia } from "./enviar";
import { excluirMidia } from "./excluir";
import { contarMidia, detalharMidia, listarMidia } from "./listar";
import { tratarPdfDaMidia } from "./rota-pdf";

/** O PDF enviado pelo editor de documento não aparece na Mídia para a Comunicação até ir ao ar (#152, E95). */
async function rascunhoComPdf() {
  const [adm, com] = [await pessoaDaEquipe("ADM"), await pessoaDaEquipe("COM")];
  const nome = `${randomUUID().slice(0, 8)}-nao-assinado.pdf`;
  const pdfMidiaId = await pdfEnviado(adm, nome);
  const { id } = await documentoSalvo(adm, "edital", await documentoCompleto("edital", adm, { pdfMidiaId }));
  return { adm, com, nome, pdfMidiaId, id };
}

const achados = async (nome: string, quem: Awaited<ReturnType<typeof pessoaDaEquipe>>) => {
  const { itens, total } = await listarMidia({ busca: nome }, { quem });
  expect(total).toBe(itens.length);
  return itens.map((i) => i.id);
};
const abrir = async (id: string, perfil: "ADM" | "COM") =>
  (await tratarPdfDaMidia(new Request("http://localhost:3000/painel/midia/x/pdf", { headers: { cookie: await sessaoDe(perfil) } }), { id, modo: "abrir" }, armazenamentoEmMemoria())).status;

describe("PDF de documento que ainda não foi ao ar (RN12, E95)", () => {
  it("a Comunicação não vê na lista, na busca nem nos detalhes; os ADMs que cuidam de documento veem (E65)", async () => {
    const { adm, com, nome, pdfMidiaId } = await rascunhoComPdf();
    expect(await achados(nome, com)).toEqual([]);
    expect(await detalharMidia(pdfMidiaId, { quem: com })).toBeUndefined();
    for (const quem of [adm, await pessoaDaEquipe("ADM_COM")]) {
      expect(await achados(nome, quem)).toEqual([pdfMidiaId]);
      expect(await detalharMidia(pdfMidiaId, { quem })).toMatchObject({ id: pdfMidiaId });
    }
  });

  it("não entra nos números do filtro da Comunicação", async () => {
    const [adm, com] = [await pessoaDaEquipe("ADM"), await pessoaDaEquipe("COM")];
    const antes = { adm: await contarMidia({ quem: adm }), com: await contarMidia({ quem: com }) };
    await pdfEnviado(adm);
    const [doAdm, daCom] = [await contarMidia({ quem: adm }), await contarMidia({ quem: com })];
    expect([doAdm.todos - antes.adm.todos, doAdm.pdfs - antes.adm.pdfs]).toEqual([1, 1]);
    expect([daCom.todos - antes.com.todos, daCom.pdfs - antes.com.pdfs]).toEqual([0, 0]);
  });

  it("pelo endereço ou pela ação, a Comunicação também não abre, não edita e não exclui", async () => {
    const { com, adm, pdfMidiaId } = await rascunhoComPdf();
    expect(await abrir(pdfMidiaId, "COM")).toBe(404);
    const semUso = await pdfEnviado(adm);
    await expect(salvarDetalhesMidia(semUso, { nomeArquivo: "x.pdf", alt: "", legenda: "" }, { quem: com })).rejects.toMatchObject({ codigo: "nao_encontrada" });
    await expect(excluirMidia(semUso, { quem: com, ...armazenamentoEmMemoria() })).rejects.toMatchObject({ codigo: "nao_encontrada" });
    expect(await detalharMidia(semUso, { quem: adm })).toBeDefined();
  });

  it("agendado continua escondido; publicado, aparece; o PDF novo do rascunho seguinte, não", async () => {
    const { adm, com, nome, pdfMidiaId, id } = await rascunhoComPdf();
    const outro = await documentoSalvo(adm, "edital", await documentoCompleto("edital", adm, { pdfMidiaId: await pdfEnviado(adm, `agendado-${nome}`) }));
    await agendarDocumento(
      { id: outro.id, revisaoBase: 1, para: new Date(Date.now() + 86_400_000), confirmoOficial: true },
      { quem: adm, fila: filaEmMemoria().fila },
    );
    await publicarDocumento({ id, revisaoBase: 1, confirmoOficial: true }, { quem: adm });
    await pdfEnviado(adm, `novo-${nome}`);
    expect(await achados(nome, com)).toEqual([pdfMidiaId]);
  });

  it("o PDF que a própria Comunicação envia na Mídia continua à vista", async () => {
    const com = await pessoaDaEquipe("COM");
    const nome = `${randomUUID().slice(0, 8)}-cartilha.pdf`;
    const { id } = await enviarMidia({ bytes: await pdf(1), nome }, { quem: com, ...armazenamentoEmMemoria() });
    expect(await achados(nome, com)).toEqual([id]);
  });
});
