import { describe, expect, it } from "vitest";

import { documentoCompleto, documentoSalvo, edicaoDoDocumento, pdfEnviado } from "@/testes/documentos";
import { pessoaDaEquipe } from "@/testes/equipe";

import { carregarDocumento, versaoPublicadaDoDocumento } from "./carregar";
import { publicarDocumento } from "./publicar";
import { salvarRascunhoDocumento } from "./salvar";

describe("versaoPublicadaDoDocumento: o que a Comunicação vê (RF42, RN12, E46)", () => {
  it("mostra os dados e o PDF que foram ao ar, não a cópia de trabalho", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const com = await pessoaDaEquipe("COM");
    const dados = await documentoCompleto("edital", adm, { resumo: "Resumo publicado." });
    const salvo = await documentoSalvo(adm, "edital", dados);
    await publicarDocumento({ id: salvo.id, revisaoBase: 1, confirmoOficial: true }, { quem: adm });
    await salvarRascunhoDocumento(
      { id: salvo.id, tipo: "edital", revisaoBase: 1, dados: { ...dados, resumo: "Rascunho.", pdfMidiaId: await pdfEnviado(adm, "novo.pdf") } },
      edicaoDoDocumento(adm),
    );

    const publicada = await versaoPublicadaDoDocumento(salvo.id, { quem: com });

    expect(publicada?.dados.resumo).toBe("Resumo publicado.");
    expect(publicada?.pdf).toMatchObject({ id: dados.pdfMidiaId, nomeArquivo: "edital.pdf" });
  });

  it("nunca publicado: não há versão para mostrar", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const salvo = await documentoSalvo(adm, "edital", await documentoCompleto("edital", adm));
    expect(await versaoPublicadaDoDocumento(salvo.id, { quem: await pessoaDaEquipe("COM") })).toBeNull();
  });
});

describe("carregarDocumento: o rascunho para quem não edita documento (E96)", () => {
  it("a Comunicação não recebe o PDF nem o texto pesquisável da cópia de trabalho; os ADMs que editam recebem", async () => {
    const adm = await pessoaDaEquipe("ADM");
    const dados = await documentoCompleto("edital", adm, { textoPesquisavel: "Texto do PDF ainda não assinado." });
    const { id } = await documentoSalvo(adm, "edital", dados);

    const daCom = await carregarDocumento(id, { quem: await pessoaDaEquipe("COM") });
    expect(daCom).toMatchObject({ pdf: null, dados: { pdfMidiaId: null, textoPesquisavel: "", titulo: dados.titulo } });
    for (const quem of [adm, await pessoaDaEquipe("ADM_COM")]) {
      expect(await carregarDocumento(id, { quem })).toMatchObject({
        pdf: { id: dados.pdfMidiaId },
        dados: { pdfMidiaId: dados.pdfMidiaId, textoPesquisavel: "Texto do PDF ainda não assinado." },
      });
    }
  });
});
