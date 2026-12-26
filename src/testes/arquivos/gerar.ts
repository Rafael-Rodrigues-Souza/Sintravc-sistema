import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

import { strToU8, zipSync } from "fflate";
import { PDFDocument, StandardFonts } from "pdf-lib";
import sharp from "sharp";

/**
 * Arquivos de teste da Mídia. Só o HEIC é um arquivo de verdade (ver LEIAME.md);
 * os outros são gerados aqui, para o repositório não guardar binários sem necessidade.
 */
const pasta = join(process.cwd(), "src", "testes", "arquivos");

/** Exemplo do libheif (MIT): 1280 × 854, sem EXIF nem GPS. */
export function heicDeExemplo(): Uint8Array {
  return new Uint8Array(readFileSync(join(pasta, "exemplo.heic")));
}

/**
 * O mesmo HEIC "como o iPhone em pé grava": os pixels deitados e uma caixa `irot` (giro de 90°
 * anti-horário) no item principal. Insere a caixa e corrige os tamanhos e os deslocamentos da `iloc`.
 */
export function heicGirado(): Uint8Array {
  const b = Buffer.from(readFileSync(join(pasta, "exemplo.heic")));
  const caixas = (buf: Buffer, ini: number, fim: number) => {
    const r: Record<string, { o: number; s: number }> = {};
    for (let o = ini; o < fim; o += buf.readUInt32BE(o)) r[buf.toString("latin1", o + 4, o + 8)] = { o, s: buf.readUInt32BE(o) };
    return r;
  };
  const meta = caixas(b, 0, b.length).meta!;
  const m = caixas(b, meta.o + 12, meta.o + meta.s);
  const { ipco, ipma } = caixas(b, m.iprp!.o + 8, m.iprp!.o + m.iprp!.s) as Record<"ipco" | "ipma", { o: number; s: number }>;
  const principal = b.readUInt16BE(m.pitm!.o + 12);
  let indice = 1;
  for (let o = ipco.o + 8; o < ipco.o + ipco.s; o += b.readUInt32BE(o)) indice++;
  // ipma versão 0 sem a flag 1: item de 16 bits e associação de 1 byte (o arquivo de exemplo é assim).
  if (b[ipma.o + 8] !== 0 || b[ipma.o + 11]! & 1) throw new Error("ipma fora do previsto");
  let p = ipma.o + 16;
  let fimDoItem = -1;
  for (let i = b.readUInt32BE(ipma.o + 12); i > 0; i--) {
    const qtd = b[p + 2]!;
    if (b.readUInt16BE(p) === principal) {
      b[p + 2] = qtd + 1;
      fimDoItem = p + 3 + qtd;
    }
    p += 3 + qtd;
  }
  const irot = Buffer.from([0, 0, 0, 9, ...Buffer.from("irot"), 1]);
  const novo = Buffer.concat([b.subarray(0, ipco.o + ipco.s), irot, b.subarray(ipco.o + ipco.s, fimDoItem), Buffer.from([0x80 | indice]), b.subarray(fimDoItem)]);
  const cresce = irot.length + 1;
  const somar = (pos: number, d: number) => novo.writeUInt32BE(novo.readUInt32BE(pos) + d, pos);
  somar(meta.o, cresce);
  somar(m.iprp!.o, cresce);
  somar(ipco.o, irot.length);
  somar(ipma.o + irot.length, 1);
  // iloc: os dados (mdat) vêm depois da meta, então todo deslocamento absoluto anda `cresce` bytes.
  let q = m.iloc!.o + 8;
  const versao = novo[q]!;
  q += 4;
  const [tamOff, tamLen, tamBase, tamIndice] = [novo[q]! >> 4, novo[q]! & 15, novo[q + 1]! >> 4, versao ? novo[q + 1]! & 15 : 0];
  q += 2;
  const ler = (pos: number, t: number) => (t ? novo.readUIntBE(pos, t) : 0);
  const itens = versao < 2 ? novo.readUInt16BE(q) : novo.readUInt32BE(q);
  q += versao < 2 ? 2 : 4;
  for (let i = 0; i < itens; i++) {
    q += (versao < 2 ? 2 : 4) + (versao ? 2 : 0) + 2;
    const base = ler(q, tamBase);
    if (base) novo.writeUIntBE(base + cresce, q, tamBase);
    q += tamBase;
    const extensoes = novo.readUInt16BE(q);
    q += 2;
    for (let e = 0; e < extensoes; e++) {
      q += tamIndice;
      const off = ler(q, tamOff);
      if (!base && off) novo.writeUIntBE(off + cresce, q, tamOff);
      q += tamOff + tamLen;
    }
  }
  return new Uint8Array(novo);
}

/** O HEIC de exemplo com outra largura e altura declaradas (caixas `ispe`). A imagem por dentro não muda. */
export function heicQueDeclara(largura: number, altura: number): Uint8Array {
  const b = Buffer.from(heicDeExemplo());
  for (let i = b.indexOf("ispe"); i >= 0; i = b.indexOf("ispe", i + 4)) {
    b.writeUInt32BE(largura, i + 8);
    b.writeUInt32BE(altura, i + 12);
  }
  return new Uint8Array(b);
}

/** Foto "de celular": deitada (EXIF Orientation 6) e com GPS de Vitória da Conquista. */
export async function jpgComGps(largura = 4000, altura = 3000): Promise<Uint8Array> {
  const buffer = await sharp({ create: { width: largura, height: altura, channels: 3, background: "#c33" } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .withExif({
      IFD0: { Make: "Apple" },
      IFD3: {
        GPSLatitudeRef: "S",
        GPSLatitude: "14/1 51/1 0/1",
        GPSLongitudeRef: "W",
        GPSLongitude: "40/1 50/1 0/1",
      },
    })
    .toBuffer();
  return new Uint8Array(buffer);
}

export async function imagem(formato: "png" | "webp" | "gif" | "avif", largura = 300, altura = 200) {
  const base = sharp({ create: { width: largura, height: altura, channels: 3, background: "#036" } });
  return new Uint8Array(await base.toFormat(formato).toBuffer());
}

export function svg(): Uint8Array {
  return strToU8('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
}

export async function pdf(paginas: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < paginas; i++) doc.addPage();
  return doc.save();
}

/** PDF com texto de verdade: uma página para cada texto (para a extração do texto pesquisável, P3). */
export async function pdfComTexto(paginas: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  for (const texto of paginas) doc.addPage().drawText(texto, { x: 50, y: 700, size: 14, font: fonte });
  return doc.save();
}

/** PDF escrito à mão, só com os objetos: o pdf-lib monta a lista de posições sozinho ao abrir. */
function pdfComObjetos(objetos: (string | Uint8Array)[]): Uint8Array {
  const partes = objetos.flatMap((corpo, i) => [`${i + 1} 0 obj\n`, corpo, "\nendobj\n"]);
  const final = `trailer\n<</Root 1 0 R/Size ${objetos.length + 1}>>\n%%EOF`;
  return new Uint8Array(Buffer.concat(["%PDF-1.7\n", ...partes, final].map((p) => Buffer.from(p as string))));
}

/** Um trecho comprimido que, aberto, ocupa `mb` MB de espaços. */
function trechoComprimido(mb: number, dicionario = "", comeco = ""): Uint8Array {
  const comprimido = deflateSync(Buffer.concat([Buffer.from(comeco), Buffer.alloc(mb * 1024 * 1024, 0x20), Buffer.from("<</A 1>>")]));
  return Buffer.concat([
    Buffer.from(`<<${dicionario}/Filter/FlateDecode/Length ${comprimido.length}>>\nstream\n`),
    comprimido,
    Buffer.from("\nendstream"),
  ]);
}

const CATALOGO = "<</Type/Catalog/Pages 2 0 R>>";

/**
 * PDFs pequenos feitos para derrubar o servidor (#152, E95):
 * - `objetos`: um pacote de objetos que abre 128 MB já na contagem das páginas;
 * - `pagina`: a contagem é normal, mas o texto da página abre 128 MB;
 * - `arvore`: cada nível aponta duas vezes para o seguinte, 2^60 páginas. Contar não termina nunca.
 */
export function pdfAdulterado(caso: "objetos" | "pagina" | "arvore"): Uint8Array {
  if (caso === "arvore") {
    const niveis = Array.from({ length: 60 }, (_, i) => `<</Type/Pages/Kids[${i + 3} 0 R ${i + 3} 0 R]/Count 2>>`);
    return pdfComObjetos([CATALOGO, ...niveis, "<</Type/Page/Parent 2 0 R/MediaBox[0 0 9 9]>>"]);
  }
  const paginas = "<</Type/Pages/Kids[3 0 R]/Count 1>>";
  return caso === "objetos"
    ? pdfComObjetos([CATALOGO, paginas, "<</Type/Page/Parent 2 0 R/MediaBox[0 0 9 9]>>", trechoComprimido(128, "/Type/ObjStm/N 1/First 4", "5 0 ")])
    : pdfComObjetos([CATALOGO, paginas, "<</Type/Page/Parent 2 0 R/MediaBox[0 0 9 9]/Resources<<>>/Contents 4 0 R>>", trechoComprimido(128)]);
}

const TIPOS_OOXML = {
  docx: ["word/document.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"],
  docm: ["word/document.xml", "application/vnd.ms-word.document.macroEnabled.main+xml"],
  xlsx: ["xl/workbook.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"],
  xlsm: ["xl/workbook.xml", "application/vnd.ms-excel.sheet.macroEnabled.main+xml"],
} as const;

/** Documento do Office mínimo (ZIP com [Content_Types].xml). `comMacro` inclui um vbaProject.bin. */
export function office(tipo: keyof typeof TIPOS_OOXML, { comMacro = false } = {}): Uint8Array {
  const [parte, contentType] = TIPOS_OOXML[tipo];
  const tipos =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    `<Override PartName="/${parte}" ContentType="${contentType}"/></Types>`;
  return zipSync({
    "[Content_Types].xml": strToU8(tipos),
    [parte]: strToU8("<x/>"),
    ...(comMacro ? { "word/vbaProject.bin": new Uint8Array([1, 2, 3]) } : {}),
  });
}

/** Troca a quantidade de itens que o ZIP declara: no registro final comum ou num registro ZIP64 a mais. */
export function zipQueDeclara(zip: Uint8Array, itens: number, { zip64 = false } = {}): Uint8Array {
  const fim = zip.length - 22; // registro final do ZIP sem comentário, como o fflate grava
  if (!zip64) {
    const b = Buffer.from(zip);
    b.writeUInt16LE(itens, fim + 8);
    b.writeUInt16LE(itens, fim + 10);
    return new Uint8Array(b);
  }
  const registro = Buffer.alloc(76);
  registro.writeUInt32LE(0x06064b50, 0); // registro final do ZIP64 (56 bytes)
  registro.writeUInt32LE(itens, 32);
  registro.writeUInt32LE(Buffer.from(zip).readUInt32LE(fim + 16), 48);
  registro.writeUInt32LE(0x07064b50, 56); // localizador (20 bytes)
  registro.writeUInt32LE(fim, 64);
  return new Uint8Array(Buffer.concat([zip.subarray(0, fim), registro, zip.subarray(fim)]));
}

/** Documento do LibreOffice mínimo: o arquivo `mimetype` vem primeiro e sem compressão. `extras` são itens a mais no ZIP. */
export function openDocument(tipo: "odt" | "ods", extras: Record<string, Uint8Array> = {}): Uint8Array {
  const mime =
    tipo === "odt" ? "application/vnd.oasis.opendocument.text" : "application/vnd.oasis.opendocument.spreadsheet";
  return zipSync({ mimetype: [strToU8(mime), { level: 0 }], "content.xml": strToU8("<x/>"), ...extras });
}

/** Cabeçalho de um arquivo OLE (Word 97–2003, .doc / .xls). */
export function ole(): Uint8Array {
  const bytes = new Uint8Array(2048);
  bytes.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  return bytes;
}
