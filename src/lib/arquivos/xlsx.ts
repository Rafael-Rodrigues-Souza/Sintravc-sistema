import { strToU8, zipSync } from "fflate";

/**
 * Uma planilha `.xlsx` mínima, montada à mão com o `fflate` (E69, sem dependência nova). Abre no Excel e no
 * LibreOffice: uma aba por seção, a primeira linha em negrito, texto como `inlineStr` (sem a tabela de textos
 * compartilhados) e número como número. Datas entram já como texto no horário da Bahia, por quem chama.
 */

export type Celula = string | number | null;
export type Aba = { nome: string; linhas: Celula[][] };

/** A letra da coluna: 0 → A, 25 → Z, 26 → AA. */
export function letraDaColuna(indice: number): string {
  let letras = "";
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) letras = String.fromCharCode(65 + ((n - 1) % 26)) + letras;
  return letras;
}

/** Texto seguro para o XML: escapa & < > " ' e tira os caracteres de controle que o XML não aceita. */
export function escaparXml(texto: string): string {
  return texto
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** O nome da aba como o Excel aceita: até 31 letras, sem : \ / ? * [ ], e sem repetir. */
function nomesDasAbas(abas: Aba[]): string[] {
  const usados = new Set<string>();
  return abas.map((aba, i) => {
    const base = aba.nome.replace(/[:\\/?*[\]]/g, " ").trim().slice(0, 31) || `Aba ${i + 1}`;
    let nome = base;
    for (let n = 2; usados.has(nome.toLowerCase()); n++) nome = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
    usados.add(nome.toLowerCase());
    return nome;
  });
}

function celula(valor: Celula, referencia: string, estilo: number): string {
  const s = estilo ? ` s="${estilo}"` : "";
  if (valor === null || valor === "") return "";
  if (typeof valor === "number" && Number.isFinite(valor)) return `<c r="${referencia}"${s}><v>${valor}</v></c>`;
  return `<c r="${referencia}"${s} t="inlineStr"><is><t xml:space="preserve">${escaparXml(String(valor))}</t></is></c>`;
}

function planilha(aba: Aba): string {
  const colunas = Math.max(0, ...aba.linhas.map((l) => l.length));
  const larguras = Array.from({ length: colunas }, (_, c) =>
    Math.min(60, Math.max(8, ...aba.linhas.map((l) => String(l[c] ?? "").length + 2))),
  );
  const cols = colunas ? `<cols>${larguras.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const linhas = aba.linhas
    .map((linha, l) => `<row r="${l + 1}">${linha.map((v, c) => celula(v, `${letraDaColuna(c)}${l + 1}`, l === 0 ? 1 : 0)).join("")}</row>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${linhas}</sheetData></worksheet>`;
}

const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Os bytes do `.xlsx` com as abas na ordem dada. */
export function gerarXlsx(abas: Aba[]): Uint8Array {
  if (abas.length === 0) throw new Error("A planilha precisa de pelo menos uma aba.");
  const nomes = nomesDasAbas(abas);
  const arquivos: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${abas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("\n")}
</Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`),
    "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${nomes.map((nome, i) => `<sheet name="${escaparXml(nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>
</workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${abas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("\n")}
<Relationship Id="rId${abas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`),
    "xl/styles.xml": strToU8(ESTILOS),
  };
  abas.forEach((aba, i) => (arquivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(planilha(aba))));
  return zipSync(arquivos, { level: 6 });
}
