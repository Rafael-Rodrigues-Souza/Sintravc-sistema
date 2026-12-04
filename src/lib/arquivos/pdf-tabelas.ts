import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

/**
 * Um PDF de tabelas com a fonte padrão (Helvetica), pelo `pdf-lib`, sem dependência nova (E69). A fonte
 * padrão usa o WinAnsi: acentos, ç, “·” e “—” saem certos; o que ficar fora dele (emoji, outras escritas)
 * vira “?” antes de desenhar, para o arquivo nunca falhar por causa de um nome. A4 deitado, com o cabeçalho
 * da tabela repetido em cada página nova e “Página N de M” no rodapé.
 */

export type ColunaDoPdf = { nome: string; /** Fração da largura útil (todas somam 1). */ largura: number; direita?: boolean };
export type TabelaDoPdf = { titulo: string; colunas: ColunaDoPdf[]; linhas: string[][]; total?: string[]; vazio?: string };
export type DocumentoDoPdf = {
  titulo: string;
  /** Linhas pequenas embaixo do título (período, serviços, quem gerou). */
  informacoes: string[];
  tabelas: TabelaDoPdf[];
  observacao?: string;
  assinatura?: boolean;
};

const LARGURA = 842;
const ALTURA = 595;
const MARGEM = 36;
const UTIL = LARGURA - 2 * MARGEM;
const TAMANHO = 8.5;
const LINHA = 15;
const CINZA = rgb(0.38, 0.4, 0.45);
const FUNDO_CABECALHO = rgb(0.92, 0.93, 0.95);
const PRETO = rgb(0.06, 0.09, 0.16);

/** Troca por “?” o que a fonte padrão não sabe desenhar (cada caractere conferido uma vez). */
function criarLimpeza(fonte: PDFFont) {
  const aceitos = new Map<string, boolean>();
  return (texto: string) =>
    Array.from(texto.replace(/[\r\n\t]+/g, " "))
      .map((c) => {
        if (!aceitos.has(c)) {
          try {
            fonte.encodeText(c);
            aceitos.set(c, true);
          } catch {
            aceitos.set(c, false);
          }
        }
        return aceitos.get(c) ? c : "?";
      })
      .join("");
}

export async function gerarPdfDeTabelas(documento: DocumentoDoPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(documento.titulo);
  pdf.setCreator("SINTRAVC");
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const limpar = criarLimpeza(normal);

  /** Corta o texto com “…” para caber na largura. */
  const caber = (texto: string, fonte: PDFFont, tamanho: number, largura: number) => {
    let t = limpar(texto);
    if (fonte.widthOfTextAtSize(t, tamanho) <= largura) return t;
    while (t.length > 0 && fonte.widthOfTextAtSize(`${t}…`, tamanho) > largura) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  };

  let pagina: PDFPage = pdf.addPage([LARGURA, ALTURA]);
  let y = ALTURA - MARGEM;
  const novaPagina = () => {
    pagina = pdf.addPage([LARGURA, ALTURA]);
    y = ALTURA - MARGEM;
  };
  const escrever = (texto: string, x: number, fonte: PDFFont, tamanho: number, cor = PRETO, largura = UTIL) =>
    pagina.drawText(caber(texto, fonte, tamanho, largura), { x, y, size: tamanho, font: fonte, color: cor });

  // Cabeçalho do documento.
  y -= 6;
  escrever(documento.titulo, MARGEM, negrito, 15);
  y -= 18;
  for (const info of documento.informacoes) {
    escrever(info, MARGEM, normal, 9, CINZA);
    y -= 13;
  }
  if (documento.observacao) {
    escrever(documento.observacao, MARGEM, normal, 8.5, CINZA);
    y -= 13;
  }

  for (const tabela of documento.tabelas) {
    const posicoes: number[] = [];
    tabela.colunas.reduce((x, c) => (posicoes.push(x), x + c.largura * UTIL), MARGEM);
    const celula = (texto: string, i: number, fonte: PDFFont) => {
      const coluna = tabela.colunas[i]!;
      const largura = coluna.largura * UTIL - 8;
      const t = caber(texto, fonte, TAMANHO, largura);
      const x = coluna.direita ? posicoes[i]! + 4 + largura - fonte.widthOfTextAtSize(t, TAMANHO) : posicoes[i]! + 4;
      pagina.drawText(t, { x, y: y + 4, size: TAMANHO, font: fonte, color: PRETO });
    };
    const cabecalho = () => {
      pagina.drawRectangle({ x: MARGEM, y, width: UTIL, height: LINHA, color: FUNDO_CABECALHO });
      tabela.colunas.forEach((c, i) => celula(c.nome, i, negrito));
      y -= LINHA;
    };

    // Título da seção, com o cabeçalho e pelo menos uma linha na mesma página.
    if (y - 22 - 3 * LINHA < MARGEM + 16) novaPagina();
    y -= 14;
    escrever(tabela.titulo, MARGEM, negrito, 11.5);
    y -= 8 + LINHA;
    cabecalho();

    if (tabela.linhas.length === 0) {
      pagina.drawText(caber(tabela.vazio ?? "Nenhum atendimento neste período.", normal, TAMANHO, UTIL), { x: MARGEM + 4, y: y + 4, size: TAMANHO, font: normal, color: CINZA });
      y -= LINHA;
    }
    const todas = tabela.total ? [...tabela.linhas, tabela.total] : tabela.linhas;
    todas.forEach((linha, l) => {
      if (y < MARGEM + 16) {
        novaPagina();
        y -= LINHA;
        cabecalho();
      }
      const ehTotal = tabela.total !== undefined && l === todas.length - 1;
      linha.forEach((texto, i) => celula(texto, i, ehTotal ? negrito : normal));
      pagina.drawLine({ start: { x: MARGEM, y }, end: { x: MARGEM + UTIL, y }, thickness: 0.4, color: FUNDO_CABECALHO });
      y -= LINHA;
    });
  }

  if (documento.assinatura) {
    if (y < MARGEM + 90) novaPagina();
    y -= 60;
    const larguraDaLinha = 240;
    for (const [x, rotulo] of [
      [MARGEM, "Responsável pelo relatório"],
      [MARGEM + UTIL - larguraDaLinha, "Visto da diretoria"],
    ] as const) {
      pagina.drawLine({ start: { x, y }, end: { x: x + larguraDaLinha, y }, thickness: 0.8, color: PRETO });
      pagina.drawText(limpar(rotulo), { x, y: y - 12, size: 9, font: normal, color: CINZA });
      pagina.drawText(limpar("Data: ____/____/________"), { x, y: y - 26, size: 9, font: normal, color: CINZA });
    }
  }

  const paginas = pdf.getPages();
  paginas.forEach((p, i) => {
    const texto = `Página ${i + 1} de ${paginas.length}`;
    p.drawText(texto, { x: LARGURA - MARGEM - normal.widthOfTextAtSize(texto, 8), y: MARGEM - 14, size: 8, font: normal, color: CINZA });
  });
  return pdf.save();
}
