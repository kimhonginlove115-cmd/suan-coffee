import type { AppLang, FinanceEntry, Order } from '../types';

// ---- Minimal Standards-Compliant ZIP Builder (STORE method, UTF-8 filenames) ----
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(d: Date): { time: number; date: number } {
  const yr = Math.max(1980, d.getFullYear());
  const time = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() >> 1) & 0x1f);
  const date = (((yr - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f);
  return { time, date };
}

function buildZipArchive(entries: Array<{ name: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const now = toDosTimeDate(new Date());
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = encoder.encode(entry.content);
    const crc = crc32(dataBytes);

    // Local File Header (30 bytes + filename)
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // compression method: STORE
    lv.setUint16(10, now.time, true);
    lv.setUint16(12, now.date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    // Central Directory Header (46 bytes + filename)
    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, now.time, true);
    cv.setUint16(14, now.date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    localParts.push(lh, dataBytes);
    centralParts.push(ch);
    offset += lh.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((acc, part) => acc + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out;
}

// ---- OOXML Helpers & Styles ----
function xmlEsc(raw: unknown): string {
  // Strip invalid XML 1.0 control characters to ensure Excel opens cleanly
  const cleaned = String(raw ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(zeroIdx: number): string {
  let n = zeroIdx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function sanitizeSheetName(raw: string, used: Set<string>): string {
  let base = raw.replace(/[:\\/?*\[\]]/g, ' ').trim() || 'Sheet';
  if (base.length > 31) base = base.slice(0, 31).trim();
  let candidate = base;
  let n = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` ${n++}`;
    candidate = `${base.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

const STYLE = {
  DEFAULT: 0,
  BANNER_TITLE: 1,
  BANNER_SUBTITLE: 2,
  SECTION_HEADER: 3,
  TABLE_HEADER: 4,
  CELL_TEXT: 5,
  CELL_TEXT_ALT: 6,
  CELL_CENTER: 7,
  CELL_CENTER_ALT: 8,
  CELL_USD: 9,
  CELL_USD_ALT: 10,
  CELL_INCOME_USD: 11,
  CELL_EXPENSE_USD: 12,
  CELL_KHR: 13,
  CELL_PERCENT: 14,
  TOTAL_LABEL: 15,
  TOTAL_USD: 16,
  TOTAL_EXPENSE_USD: 17,
  NET_PROFIT: 18,
  NET_LOSS: 19,
  CELL_INT: 20,
  CELL_INT_ALT: 21,
  TABLE_HEADER_RIGHT: 22,
  TABLE_HEADER_CENTER: 23,
} as const;

type StyleId = (typeof STYLE)[keyof typeof STYLE];

interface CellSpec {
  v?: string | number | null;
  f?: string; // Excel formula without leading '='
  s?: StyleId;
  colSpan?: number;
}

interface RowSpec {
  cells: CellSpec[];
  height?: number;
}

interface SheetSpec {
  name: string;
  rows: RowSpec[];
  colWidths?: number[];
  freezeRow?: number; // 1-indexed row count above split
}

function buildStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="4">
    <numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/>
    <numFmt numFmtId="165" formatCode="#,##0&quot; ៛&quot;"/>
    <numFmt numFmtId="166" formatCode="0.0%"/>
    <numFmt numFmtId="167" formatCode="#,##0"/>
  </numFmts>
  <fonts count="10">
    <font><sz val="11"/><color rgb="FF1E293B"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><i/><sz val="10"/><color rgb="FF334155"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF0D4A3E"/><name val="Calibri"/></font>
    <font><b/><sz val="10.5"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF047857"/><name val="Calibri"/></font>
    <font><b/><sz val="10.5"/><color rgb="FFDC2626"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="11.5"/><color rgb="FF065F46"/><name val="Calibri"/></font>
    <font><b/><sz val="11.5"/><color rgb="FF991B1B"/><name val="Calibri"/></font>
  </fonts>
  <fills count="10">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0D4A3E"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE8F2EF"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF2F2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill>
  </fills>
  <borders count="4">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
    </border>
    <border>
      <left style="thin"><color rgb="FF94A3B8"/></left>
      <right style="thin"><color rgb="FF94A3B8"/></right>
      <top style="medium"><color rgb="FF0D4A3E"/></top>
      <bottom style="double"><color rgb="FF0D4A3E"/></bottom>
    </border>
    <border>
      <bottom style="medium"><color rgb="FF0D4A3E"/></bottom>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="24">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="4" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="5" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="6" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="7" fillId="7" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="164" fontId="3" fillId="7" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="6" fillId="9" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="8" fillId="8" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="9" fillId="9" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="167" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="167" fontId="0" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="4" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
}

function estimateDisplayWidth(val: unknown): number {
  const s = String(val ?? '');
  if (!s) return 0;
  let w = 0;
  for (const ch of s) {
    // Khmer & CJK glyphs take slightly wider cell space in Excel
    const code = ch.charCodeAt(0);
    w += code >= 0x1780 && code <= 0x17ff ? 1.35 : code > 0xff ? 1.5 : 1.0;
  }
  return Math.ceil(w);
}

function buildWorksheetXml(sheet: SheetSpec): string {
  const merges: string[] = [];
  const computedWidths: number[] = [...(sheet.colWidths || [])];

  const rowXmls: string[] = sheet.rows.map((row, rIdx) => {
    const rowNum = rIdx + 1;
    let cIdx = 0;
    const cellXmls: string[] = [];

    for (const cell of row.cells) {
      const span = Math.max(1, Number(cell.colSpan || 1));
      const startRef = `${colLetter(cIdx)}${rowNum}`;
      const styleIdx = cell.s ?? STYLE.DEFAULT;

      if (span > 1) {
        const endRef = `${colLetter(cIdx + span - 1)}${rowNum}`;
        merges.push(`${startRef}:${endRef}`);
      } else if (!sheet.colWidths?.[cIdx]) {
        const len = estimateDisplayWidth(cell.v);
        computedWidths[cIdx] = Math.min(44, Math.max(computedWidths[cIdx] || 10, len + 3));
      }

      if (cell.f) {
        const valTag = typeof cell.v === 'number' && Number.isFinite(cell.v) ? `<v>${cell.v}</v>` : '';
        cellXmls.push(`<c r="${startRef}" s="${styleIdx}" t="n"><f>${xmlEsc(cell.f)}</f>${valTag}</c>`);
      } else if (typeof cell.v === 'number' && Number.isFinite(cell.v)) {
        cellXmls.push(`<c r="${startRef}" s="${styleIdx}" t="n"><v>${cell.v}</v></c>`);
      } else if (cell.v !== undefined && cell.v !== null && String(cell.v) !== '') {
        cellXmls.push(`<c r="${startRef}" s="${styleIdx}" t="inlineStr"><is><t>${xmlEsc(cell.v)}</t></is></c>`);
      } else {
        cellXmls.push(`<c r="${startRef}" s="${styleIdx}"/>`);
      }

      // Emit empty styled placeholder cells for merged spans so borders/fills stay continuous
      for (let m = 1; m < span; m++) {
        cellXmls.push(`<c r="${colLetter(cIdx + m)}${rowNum}" s="${styleIdx}"/>`);
      }
      cIdx += span;
    }

    const ht = row.height ? ` ht="${row.height}" customHeight="1"` : '';
    return `<row r="${rowNum}"${ht}>${cellXmls.join('')}</row>`;
  });

  const maxCols = Math.max(
    computedWidths.length,
    ...sheet.rows.map((r) => r.cells.reduce((acc, c) => acc + Math.max(1, Number(c.colSpan || 1)), 0))
  );

  const colsXml =
    maxCols > 0
      ? `<cols>${Array.from({ length: maxCols }, (_, i) => {
          const w = sheet.colWidths?.[i] || computedWidths[i] || 14;
          return `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`;
        }).join('')}</cols>`
      : '';

  const paneXml =
    sheet.freezeRow && sheet.freezeRow > 0
      ? `<pane ySplit="${sheet.freezeRow}" topLeftCell="A${sheet.freezeRow + 1}" activePane="bottomLeft" state="frozen"/>`
      : '';

  const mergeXml =
    merges.length > 0
      ? `<mergeCells count="${merges.length}">${merges.map((ref) => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>`
      : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  <sheetViews><sheetView workbookViewId="0">${paneXml}</sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="21"/>
  ${colsXml}
  <sheetData>${rowXmls.join('')}</sheetData>
  ${mergeXml}
  <pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
  <pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

export function buildXlsxBlob(sheets: SheetSpec[]): Blob {
  const usedNames = new Set<string>();
  const normalizedSheets = sheets.map((s) => ({
    ...s,
    name: sanitizeSheetName(s.name, usedNames),
  }));

  const zipFiles: Array<{ name: string; content: string }> = [
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${normalizedSheets
    .map(
      (_, idx) =>
        `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('\n  ')}
</Types>`,
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${normalizedSheets
      .map(
        (s, idx) =>
          `<sheet name="${xmlEsc(s.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`
      )
      .join('\n    ')}
  </sheets>
  <calcPr calcId="191029" fullCalcOnLoad="1"/>
</workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${normalizedSheets
    .map(
      (_, idx) =>
        `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`
    )
    .join('\n  ')}
  <Relationship Id="rId${normalizedSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/styles.xml',
      content: buildStylesXml(),
    },
    ...normalizedSheets.map((s, idx) => ({
      name: `xl/worksheets/sheet${idx + 1}.xml`,
      content: buildWorksheetXml(s),
    })),
  ];

  const zipBytes = buildZipArchive(zipFiles);
  return new Blob([zipBytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function buildFileSlug(brandTitle?: string): string {
  return (
    String(brandTitle || 'shop')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'shop'
  );
}

// ---- Unified Finance Ledger Row ----
export interface UnifiedLedgerRow {
  id: string;
  date: string; // YYYY-MM-DD
  createdAt: number;
  type: 'income' | 'expense';
  source: 'order' | 'manual';
  category: string;
  title: string;
  paymentMethod: string;
  amount: number;
  note?: string;
  isArchivedOrder?: boolean;
  sourceOrderId?: string;
  orderPaid?: boolean;
}

export interface FinanceExportParams {
  shopName: string;
  brandTitle: string;
  lang: AppLang;
  periodLabel: string;
  khrRate: number;
  includeOrders: boolean;
  verifiedOrdersOnly: boolean;
  orders: Order[];
  manualEntries: FinanceEntry[];
  ledgerRows: UnifiedLedgerRow[];
  summary: {
    orderIncome: number;
    manualIncome: number;
    totalIncome: number;
    totalExpense: number;
    netProfit: number;
    marginPercent: number;
    cashNet: number;
    khqrNet: number;
    bankNet: number;
  };
  expenseCategories: Array<{ category: string; count: number; total: number }>;
  incomeCategories: Array<{ category: string; count: number; total: number }>;
}

export function exportFinanceWorkbookXlsx(params: FinanceExportParams): void {
  const {
    shopName,
    brandTitle,
    lang,
    periodLabel,
    khrRate,
    orders,
    ledgerRows,
    summary,
    expenseCategories,
    incomeCategories,
  } = params;
  const isEn = lang === 'en';
  const generatedStr = new Date().toLocaleString();
  const rate = Math.max(100, Number(khrRate) || 4100);

  // ---- Sheet 1: Summary & P&L ----
  const summaryRows: RowSpec[] = [
    {
      height: 34,
      cells: [
        {
          v: `${shopName || brandTitle} — ${isEn ? 'Income, Expense & Profit Report' : 'របាយការណ៍ចំណូល ចំណាយ និងប្រាក់ចំណេញ'}`,
          s: STYLE.BANNER_TITLE,
          colSpan: 4,
        },
      ],
    },
    {
      height: 22,
      cells: [
        {
          v: `${isEn ? 'Period' : 'រយៈពេល'}: ${periodLabel}   |   ${isEn ? 'Rate' : 'អត្រាប្តូរប្រាក់'}: $1 = ${rate.toLocaleString()} ៛   |   ${isEn ? 'Generated' : 'ទាញយកនៅ'}: ${generatedStr}`,
          s: STYLE.BANNER_SUBTITLE,
          colSpan: 4,
        },
      ],
    },
    { height: 10, cells: [] },
    {
      height: 24,
      cells: [
        {
          v: isEn ? '1. Profit & Loss Overview (P&L)' : '១. សង្ខេបចំណូល ចំណាយ & ចំណេញសុទ្ធ',
          s: STYLE.SECTION_HEADER,
          colSpan: 4,
        },
      ],
    },
    {
      height: 24,
      cells: [
        { v: isEn ? 'Item' : 'បរិយាយ', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Amount (USD)' : 'ទឹកប្រាក់ (USD)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Amount (KHR)' : 'ទឹកប្រាក់ (រៀល)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Notes / Status' : 'សម្គាល់', s: STYLE.TABLE_HEADER },
      ],
    },
    {
      height: 22,
      cells: [
        { v: isEn ? 'Order Sales Revenue (System Orders)' : 'ចំណូលពីការលក់ (Orders ក្នុងប្រព័ន្ធ)', s: STYLE.CELL_TEXT },
        { v: summary.orderIncome, s: STYLE.CELL_USD },
        { v: Math.round(summary.orderIncome * rate), s: STYLE.CELL_KHR },
        {
          v: params.includeOrders
            ? `${orders.length + ledgerRows.filter((r) => r.isArchivedOrder).length} ${isEn ? 'orders' : 'វិក្កយបត្រ'}${params.verifiedOrdersOnly ? (isEn ? ' (Verified Paid Only)' : ' (តែទូទាត់រួច)') : ''}`
            : isEn
              ? 'Excluded by filter'
              : 'បានបិទមិនរាប់បញ្ចូល',
          s: STYLE.CELL_TEXT,
        },
      ],
    },
    {
      height: 22,
      cells: [
        { v: isEn ? 'Additional Manual Income' : 'ចំណូលបន្ថែមផ្សេងទៀត (Manual)', s: STYLE.CELL_TEXT_ALT },
        { v: summary.manualIncome, s: STYLE.CELL_USD_ALT },
        { v: Math.round(summary.manualIncome * rate), s: STYLE.CELL_KHR },
        { v: isEn ? 'Walk-in, catering, other income' : 'លក់ផ្ទាល់ក្រៅប្រព័ន្ធ ឬចំណូលផ្សេងៗ', s: STYLE.CELL_TEXT_ALT },
      ],
    },
    {
      height: 24,
      cells: [
        { v: isEn ? 'Total Income' : 'ចំណូលសរុប (Total Income)', s: STYLE.TOTAL_LABEL },
        { f: 'B6+B7', v: summary.totalIncome, s: STYLE.TOTAL_USD },
        { f: 'C6+C7', v: Math.round(summary.totalIncome * rate), s: STYLE.CELL_KHR },
        { v: '+', s: STYLE.TOTAL_LABEL },
      ],
    },
    {
      height: 24,
      cells: [
        { v: isEn ? 'Total Expenses' : 'ចំណាយសរុប (Total Expenses)', s: STYLE.TOTAL_LABEL },
        { v: summary.totalExpense, s: STYLE.TOTAL_EXPENSE_USD },
        { v: Math.round(summary.totalExpense * rate), s: STYLE.CELL_KHR },
        { v: '-', s: STYLE.TOTAL_LABEL },
      ],
    },
    {
      height: 28,
      cells: [
        { v: isEn ? 'Net Profit / (Loss)' : 'ប្រាក់ចំណេញ / ខាតសុទ្ធ (Net Profit)', s: STYLE.TOTAL_LABEL },
        {
          f: 'B8-B9',
          v: summary.netProfit,
          s: summary.netProfit >= 0 ? STYLE.NET_PROFIT : STYLE.NET_LOSS,
        },
        {
          f: 'C8-C9',
          v: Math.round(summary.netProfit * rate),
          s: summary.netProfit >= 0 ? STYLE.NET_PROFIT : STYLE.NET_LOSS,
        },
        {
          v:
            summary.netProfit >= 0
              ? `${isEn ? 'Profit' : 'ចំណេញ'} (${summary.marginPercent.toFixed(1)}%)`
              : `${isEn ? 'Loss' : 'ខាត'} (${summary.marginPercent.toFixed(1)}%)`,
          s: summary.netProfit >= 0 ? STYLE.CELL_INCOME_USD : STYLE.CELL_EXPENSE_USD,
        },
      ],
    },
    { height: 14, cells: [] },
    {
      height: 24,
      cells: [
        {
          v: isEn ? '2. Net Cashflow by Payment Method' : '២. សមតុល្យសាច់ប្រាក់តាមវិធីទូទាត់',
          s: STYLE.SECTION_HEADER,
          colSpan: 4,
        },
      ],
    },
    {
      height: 24,
      cells: [
        { v: isEn ? 'Payment Method' : 'វិធីទូទាត់', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Net Balance (USD)' : 'សមតុល្យសុទ្ធ (USD)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Net Balance (KHR)' : 'សមតុល្យសុទ្ធ (រៀល)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Account Type' : 'ប្រភេទគណនី', s: STYLE.TABLE_HEADER },
      ],
    },
    {
      height: 22,
      cells: [
        { v: 'Cash', s: STYLE.CELL_TEXT },
        { v: summary.cashNet, s: summary.cashNet >= 0 ? STYLE.CELL_INCOME_USD : STYLE.CELL_EXPENSE_USD },
        { v: Math.round(summary.cashNet * rate), s: STYLE.CELL_KHR },
        { v: isEn ? 'Cash Drawer' : 'ប្រអប់សាច់ប្រាក់ផ្ទាល់', s: STYLE.CELL_TEXT },
      ],
    },
    {
      height: 22,
      cells: [
        { v: 'KHQR / ABA', s: STYLE.CELL_TEXT_ALT },
        { v: summary.khqrNet, s: summary.khqrNet >= 0 ? STYLE.CELL_INCOME_USD : STYLE.CELL_EXPENSE_USD },
        { v: Math.round(summary.khqrNet * rate), s: STYLE.CELL_KHR },
        { v: isEn ? 'ABA / Bakong QR' : 'គណនី KHQR / ABA', s: STYLE.CELL_TEXT_ALT },
      ],
    },
    {
      height: 22,
      cells: [
        { v: 'Bank Transfer', s: STYLE.CELL_TEXT },
        { v: summary.bankNet, s: summary.bankNet >= 0 ? STYLE.CELL_INCOME_USD : STYLE.CELL_EXPENSE_USD },
        { v: Math.round(summary.bankNet * rate), s: STYLE.CELL_KHR },
        { v: isEn ? 'Other Bank Transfer' : 'ផ្ទេរប្រាក់តាមធនាគារផ្សេងៗ', s: STYLE.CELL_TEXT },
      ],
    },
  ];

  // ---- Sheet 2: Detailed Cashflow Ledger ----
  // Chronological ascending for running balance calculation in Excel, or same order as UI (newest/oldest)
  const chronoRows = [...ledgerRows].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  let running = 0;
  const ledgerHeaderRowIdx = 4; // rows 1..3 banner/sub/spacer, row 4 = header
  const ledgerDataStart = 5;
  const ledgerRowsXml: RowSpec[] = [
    {
      height: 34,
      cells: [
        {
          v: `${shopName || brandTitle} — ${isEn ? 'Income & Expense Cashflow Ledger' : 'តារាងបញ្ជីចំណូល និងចំណាយលម្អិត'}`,
          s: STYLE.BANNER_TITLE,
          colSpan: 11,
        },
      ],
    },
    {
      height: 22,
      cells: [
        {
          v: `${isEn ? 'Period' : 'រយៈពេល'}: ${periodLabel}   |   ${isEn ? 'Transactions' : 'ប្រតិបត្តិការសរុប'}: ${chronoRows.length}`,
          s: STYLE.BANNER_SUBTITLE,
          colSpan: 11,
        },
      ],
    },
    { height: 8, cells: [] },
    {
      height: 26,
      cells: [
        { v: isEn ? 'No.' : 'ល.រ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Date' : 'កាលបរិច្ឆេទ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Type' : 'ប្រភេទ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Category' : 'ក្រុម / មុខទំនិញ', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Description' : 'បរិយាយ', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Payment' : 'វិធីទូទាត់', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Source' : 'ប្រភព', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Income (+ USD)' : 'ចំណូល (+ $)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Expense (- USD)' : 'ចំណាយ (- $)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Balance ($)' : 'សមតុល្យ ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Note' : 'ចំណាំ', s: STYLE.TABLE_HEADER },
      ],
    },
  ];

  let sumLedgerInc = 0;
  let sumLedgerExp = 0;
  chronoRows.forEach((row, idx) => {
    const isAlt = idx % 2 === 1;
    const isInc = row.type === 'income';
    const incVal = isInc ? row.amount : 0;
    const expVal = !isInc ? row.amount : 0;
    sumLedgerInc += incVal;
    sumLedgerExp += expVal;
    running += incVal - expVal;
    const rNum = ledgerDataStart + idx;
    const balanceFormula = idx === 0 ? `H${rNum}-I${rNum}` : `J${rNum - 1}+H${rNum}-I${rNum}`;

    ledgerRowsXml.push({
      height: 22,
      cells: [
        { v: idx + 1, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: row.date, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        {
          v: isInc ? (isEn ? 'Income' : 'ចំណូល') : isEn ? 'Expense' : 'ចំណាយ',
          s: isInc ? STYLE.CELL_INCOME_USD : STYLE.CELL_EXPENSE_USD,
        },
        { v: row.category, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: row.title, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: row.paymentMethod, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        {
          v: row.isArchivedOrder
            ? isEn
              ? 'Order (Saved)'
              : 'វិក្កយបត្រ (រក្សាទុក)'
            : row.source === 'order'
              ? isEn
                ? 'Order'
                : 'វិក្កយបត្រ'
              : isEn
                ? 'Manual'
                : 'កត់ត្រា',
          s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER,
        },
        { v: isInc ? incVal : 0, s: isInc ? STYLE.CELL_INCOME_USD : isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: !isInc ? expVal : 0, s: !isInc ? STYLE.CELL_EXPENSE_USD : isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { f: balanceFormula, v: Number(running.toFixed(2)), s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: row.note || '', s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
      ],
    });
  });

  if (chronoRows.length > 0) {
    const ledgerDataEnd = ledgerDataStart + chronoRows.length - 1;
    ledgerRowsXml.push({
      height: 26,
      cells: [
        {
          v: `${isEn ? 'TOTAL' : 'សរុបរួម'} (${chronoRows.length} ${isEn ? 'entries' : 'ប្រតិបត្តិការ'})`,
          s: STYLE.TOTAL_LABEL,
          colSpan: 7,
        },
        {
          f: `SUM(H${ledgerDataStart}:H${ledgerDataEnd})`,
          v: Number(sumLedgerInc.toFixed(2)),
          s: STYLE.TOTAL_USD,
        },
        {
          f: `SUM(I${ledgerDataStart}:I${ledgerDataEnd})`,
          v: Number(sumLedgerExp.toFixed(2)),
          s: STYLE.TOTAL_EXPENSE_USD,
        },
        {
          f: `H${ledgerDataEnd + 1}-I${ledgerDataEnd + 1}`,
          v: Number((sumLedgerInc - sumLedgerExp).toFixed(2)),
          s: sumLedgerInc - sumLedgerExp >= 0 ? STYLE.NET_PROFIT : STYLE.NET_LOSS,
        },
        { v: '', s: STYLE.TOTAL_LABEL },
      ],
    });
  } else {
    ledgerRowsXml.push({
      height: 24,
      cells: [
        {
          v: isEn ? 'No transactions in selected date range' : 'មិនទាន់មានប្រតិបត្តិការក្នុងរយៈពេលនេះទេ',
          s: STYLE.CELL_CENTER,
          colSpan: 11,
        },
      ],
    });
  }

  // ---- Sheet 3: Category Breakdown ----
  const catRowsXml: RowSpec[] = [
    {
      height: 34,
      cells: [
        {
          v: `${shopName || brandTitle} — ${isEn ? 'Breakdown by Category' : 'សង្ខេបតាមក្រុមចំណូល និងចំណាយ'}`,
          s: STYLE.BANNER_TITLE,
          colSpan: 5,
        },
      ],
    },
    {
      height: 22,
      cells: [
        { v: `${isEn ? 'Period' : 'រយៈពេល'}: ${periodLabel}`, s: STYLE.BANNER_SUBTITLE, colSpan: 5 },
      ],
    },
    { height: 8, cells: [] },
    {
      height: 24,
      cells: [
        { v: isEn ? 'Type' : 'ប្រភេទ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Category' : 'ក្រុម / ចំណាត់ថ្នាក់', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Count' : 'ចំនួនដង', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Total (USD)' : 'សរុប (USD)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Share (%)' : 'ភាគរយ (%)', s: STYLE.TABLE_HEADER_RIGHT },
      ],
    },
  ];

  const pushCatBlock = (
    typeLabel: string,
    items: Array<{ category: string; count: number; total: number }>,
    grandTotal: number,
    isExpenseBlock: boolean
  ) => {
    if (items.length === 0) return;
    items.forEach((it, idx) => {
      const isAlt = idx % 2 === 1;
      catRowsXml.push({
        height: 22,
        cells: [
          { v: typeLabel, s: isExpenseBlock ? STYLE.CELL_EXPENSE_USD : STYLE.CELL_INCOME_USD },
          { v: it.category, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
          { v: it.count, s: isAlt ? STYLE.CELL_INT_ALT : STYLE.CELL_INT },
          { v: it.total, s: isExpenseBlock ? STYLE.CELL_EXPENSE_USD : STYLE.CELL_INCOME_USD },
          { v: grandTotal > 0 ? it.total / grandTotal : 0, s: STYLE.CELL_PERCENT },
        ],
      });
    });
  };

  pushCatBlock(isEn ? 'Expense' : 'ចំណាយ', expenseCategories, summary.totalExpense, true);
  pushCatBlock(isEn ? 'Income' : 'ចំណូល', incomeCategories, summary.totalIncome, false);
  if (expenseCategories.length === 0 && incomeCategories.length === 0) {
    catRowsXml.push({
      height: 24,
      cells: [
        { v: isEn ? 'No category data' : 'មិនទាន់មានទិន្នន័យ', s: STYLE.CELL_CENTER, colSpan: 5 },
      ],
    });
  }

  // ---- Sheet 4: Orders Sales Sheet ----
  const ordersRowsXml: RowSpec[] = [
    {
      height: 34,
      cells: [
        {
          v: `${shopName || brandTitle} — ${isEn ? 'Orders Revenue Details' : 'តារាងវិក្កយបត្រលក់ប្រចាំគ្រា'}`,
          s: STYLE.BANNER_TITLE,
          colSpan: 11,
        },
      ],
    },
    {
      height: 22,
      cells: [
        {
          v: `${isEn ? 'Period' : 'រយៈពេល'}: ${periodLabel}   |   ${isEn ? 'Orders' : 'វិក្កយបត្រ'}: ${orders.length}`,
          s: STYLE.BANNER_SUBTITLE,
          colSpan: 11,
        },
      ],
    },
    { height: 8, cells: [] },
    {
      height: 26,
      cells: [
        { v: isEn ? 'Order ID' : 'លេខវិក្កយបត្រ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Timestamp' : 'ថ្ងៃ និងម៉ោង', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Type' : 'ប្រភេទ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Customer' : 'អតិថិជន', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Payment' : 'វិធីទូទាត់', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Paid Status' : 'ស្ថានភាពបង់ប្រាក់', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Items' : 'មុខទំនិញ', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Subtotal ($)' : 'តម្លៃដើម ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Discount ($)' : 'បញ្ចុះតម្លៃ ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Delivery ($)' : 'ដឹកជញ្ជូន ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Grand Total ($)' : 'សរុប ($)', s: STYLE.TABLE_HEADER_RIGHT },
      ],
    },
  ];

  const ordStart = 5;
  let sumSub = 0;
  let sumDisc = 0;
  let sumFee = 0;
  let sumGrand = 0;
  orders.forEach((o, idx) => {
    const isAlt = idx % 2 === 1;
    const sub = Number(o.subtotal || 0);
    const disc = Number(o.promoDisc || 0) + Number(o.loyaltyDisc || 0);
    const fee = Number(o.fee || 0);
    const gt = Number(o.grandTotal || 0);
    sumSub += sub;
    sumDisc += disc;
    sumFee += fee;
    sumGrand += gt;
    const itemsText = (o.items || []).map((i) => `${i.qty}x ${i.name}`).join(' | ');
    ordersRowsXml.push({
      height: 22,
      cells: [
        { v: o.id, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: o.createdAt ? new Date(o.createdAt).toLocaleString() : o.timestamp, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: o.type === 'dinein' ? `Table ${o.customer?.tableNum || 1}` : 'Delivery', s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: o.customer?.name || '-', s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: o.payment, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: o.paymentVerified ? 'PAID' : 'UNPAID', s: o.paymentVerified ? STYLE.CELL_INCOME_USD : STYLE.CELL_EXPENSE_USD },
        { v: itemsText, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: sub, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: disc, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: fee, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: gt, s: STYLE.CELL_INCOME_USD },
      ],
    });
  });

  const archivedOrderRows = params.includeOrders ? ledgerRows.filter((r) => r.isArchivedOrder) : [];
  archivedOrderRows.forEach((ar, idx) => {
    const rowIdx = orders.length + idx;
    const isAlt = rowIdx % 2 === 1;
    const gt = Number(ar.amount || 0);
    sumSub += gt;
    sumGrand += gt;
    ordersRowsXml.push({
      height: 22,
      cells: [
        { v: ar.sourceOrderId || ar.id, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: ar.date, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: isEn ? 'Saved Order' : 'រក្សាទុក', s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: ar.title, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: ar.paymentMethod, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: ar.orderPaid ? 'PAID' : 'SAVED', s: ar.orderPaid ? STYLE.CELL_INCOME_USD : STYLE.CELL_TEXT },
        { v: ar.note || '-', s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: gt, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: 0, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: 0, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: gt, s: STYLE.CELL_INCOME_USD },
      ],
    });
  });

  const totalOrdersCount = orders.length + archivedOrderRows.length;
  if (totalOrdersCount > 0) {
    const ordEnd = ordStart + totalOrdersCount - 1;
    ordersRowsXml.push({
      height: 26,
      cells: [
        { v: `${isEn ? 'TOTAL' : 'សរុប'} (${totalOrdersCount})`, s: STYLE.TOTAL_LABEL, colSpan: 7 },
        { f: `SUM(H${ordStart}:H${ordEnd})`, v: Number(sumSub.toFixed(2)), s: STYLE.TOTAL_USD },
        { f: `SUM(I${ordStart}:I${ordEnd})`, v: Number(sumDisc.toFixed(2)), s: STYLE.TOTAL_USD },
        { f: `SUM(J${ordStart}:J${ordEnd})`, v: Number(sumFee.toFixed(2)), s: STYLE.TOTAL_USD },
        { f: `SUM(K${ordStart}:K${ordEnd})`, v: Number(sumGrand.toFixed(2)), s: STYLE.TOTAL_USD },
      ],
    });
  }

  const blob = buildXlsxBlob([
    {
      name: isEn ? 'Summary_PL' : 'សង្ខេប_Summary',
      rows: summaryRows,
      colWidths: [38, 18, 20, 34],
    },
    {
      name: isEn ? 'Cashflow_Ledger' : 'តារាងចំណូលចំណាយ',
      rows: ledgerRowsXml,
      colWidths: [7, 13, 12, 22, 32, 15, 13, 15, 15, 16, 26],
      freezeRow: ledgerHeaderRowIdx,
    },
    {
      name: isEn ? 'By_Category' : 'តាមប្រភេទ',
      rows: catRowsXml,
      colWidths: [14, 30, 12, 16, 13],
      freezeRow: 4,
    },
    {
      name: isEn ? 'Order_Sales' : 'វិក្កយបត្រលក់',
      rows: ordersRowsXml,
      colWidths: [15, 21, 13, 18, 14, 13, 36, 14, 14, 13, 15],
      freezeRow: 4,
    },
  ]);

  const slug = buildFileSlug(brandTitle);
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerFileDownload(blob, `${slug}-finance-report-${dateTag}.xlsx`);
}

export function exportSalesWorkbookXlsx(params: {
  shopName: string;
  brandTitle: string;
  lang: AppLang;
  rangeLabel: string;
  orders: Order[];
  topItems: Array<{ name: string; qty: number; sales: number }>;
}): void {
  const { shopName, brandTitle, lang, rangeLabel, orders, topItems } = params;
  const isEn = lang === 'en';
  const ordStart = 5;

  const ordersRows: RowSpec[] = [
    {
      height: 34,
      cells: [
        {
          v: `${shopName || brandTitle} — ${isEn ? 'Sales & Orders Report' : 'របាយការណ៍លក់ និងវិក្កយបត្រ'}`,
          s: STYLE.BANNER_TITLE,
          colSpan: 11,
        },
      ],
    },
    {
      height: 22,
      cells: [
        {
          v: `${isEn ? 'Range' : 'រយៈពេល'}: ${rangeLabel}   |   ${isEn ? 'Orders' : 'វិក្កយបត្រ'}: ${orders.length}   |   ${isEn ? 'Exported' : 'ទាញយកនៅ'}: ${new Date().toLocaleString()}`,
          s: STYLE.BANNER_SUBTITLE,
          colSpan: 11,
        },
      ],
    },
    { height: 8, cells: [] },
    {
      height: 26,
      cells: [
        { v: isEn ? 'Order ID' : 'លេខវិក្កយបត្រ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Timestamp' : 'ថ្ងៃ និងម៉ោង', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Type' : 'ប្រភេទ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Customer' : 'អតិថិជន', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Phone' : 'លេខទូរស័ព្ទ', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Payment' : 'វិធីទូទាត់', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Paid' : 'បង់ប្រាក់', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Items' : 'មុខទំនិញ', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Subtotal ($)' : 'តម្លៃដើម ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Discount ($)' : 'បញ្ចុះតម្លៃ ($)', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Grand Total ($)' : 'សរុប ($)', s: STYLE.TABLE_HEADER_RIGHT },
      ],
    },
  ];

  let sumSub = 0;
  let sumDisc = 0;
  let sumGrand = 0;
  orders.forEach((o, idx) => {
    const isAlt = idx % 2 === 1;
    const sub = Number(o.subtotal || 0);
    const disc = Number(o.promoDisc || 0) + Number(o.loyaltyDisc || 0);
    const gt = Number(o.grandTotal || 0);
    sumSub += sub;
    sumDisc += disc;
    sumGrand += gt;
    ordersRows.push({
      height: 22,
      cells: [
        { v: o.id, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: o.createdAt ? new Date(o.createdAt).toLocaleString() : o.timestamp, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: o.type === 'dinein' ? `Table ${o.customer?.tableNum || 1}` : 'Delivery', s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: o.customer?.name || '-', s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: o.customer?.phone || '-', s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: o.payment, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: o.paymentVerified ? 'PAID' : 'UNPAID', s: o.paymentVerified ? STYLE.CELL_INCOME_USD : STYLE.CELL_EXPENSE_USD },
        { v: (o.items || []).map((i) => `${i.qty}x ${i.name}`).join(' | '), s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: sub, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: disc, s: isAlt ? STYLE.CELL_USD_ALT : STYLE.CELL_USD },
        { v: gt, s: STYLE.CELL_INCOME_USD },
      ],
    });
  });

  if (orders.length > 0) {
    const ordEnd = ordStart + orders.length - 1;
    ordersRows.push({
      height: 26,
      cells: [
        { v: `${isEn ? 'TOTAL' : 'សរុប'} (${orders.length})`, s: STYLE.TOTAL_LABEL, colSpan: 8 },
        { f: `SUM(I${ordStart}:I${ordEnd})`, v: Number(sumSub.toFixed(2)), s: STYLE.TOTAL_USD },
        { f: `SUM(J${ordStart}:J${ordEnd})`, v: Number(sumDisc.toFixed(2)), s: STYLE.TOTAL_USD },
        { f: `SUM(K${ordStart}:K${ordEnd})`, v: Number(sumGrand.toFixed(2)), s: STYLE.TOTAL_USD },
      ],
    });
  }

  const topRows: RowSpec[] = [
    {
      height: 34,
      cells: [
        {
          v: `${shopName || brandTitle} — ${isEn ? 'Best Selling Items' : 'មុខទំនិញលក់ដាច់ជាងគេ'}`,
          s: STYLE.BANNER_TITLE,
          colSpan: 4,
        },
      ],
    },
    {
      height: 22,
      cells: [{ v: `${isEn ? 'Range' : 'រយៈពេល'}: ${rangeLabel}`, s: STYLE.BANNER_SUBTITLE, colSpan: 4 }],
    },
    { height: 8, cells: [] },
    {
      height: 24,
      cells: [
        { v: isEn ? 'Rank' : 'លំដាប់', s: STYLE.TABLE_HEADER_CENTER },
        { v: isEn ? 'Menu Item' : 'ឈ្មោះមុខទំនិញ', s: STYLE.TABLE_HEADER },
        { v: isEn ? 'Qty Sold' : 'ចំនួនលក់បាន', s: STYLE.TABLE_HEADER_RIGHT },
        { v: isEn ? 'Gross Sales ($)' : 'ចំណូលសរុប ($)', s: STYLE.TABLE_HEADER_RIGHT },
      ],
    },
  ];

  let sumQty = 0;
  let sumTopSales = 0;
  topItems.forEach((it, idx) => {
    const isAlt = idx % 2 === 1;
    sumQty += it.qty;
    sumTopSales += it.sales;
    topRows.push({
      height: 22,
      cells: [
        { v: idx + 1, s: isAlt ? STYLE.CELL_CENTER_ALT : STYLE.CELL_CENTER },
        { v: it.name, s: isAlt ? STYLE.CELL_TEXT_ALT : STYLE.CELL_TEXT },
        { v: it.qty, s: isAlt ? STYLE.CELL_INT_ALT : STYLE.CELL_INT },
        { v: it.sales, s: STYLE.CELL_INCOME_USD },
      ],
    });
  });

  if (topItems.length > 0) {
    const endRow = 5 + topItems.length - 1;
    topRows.push({
      height: 26,
      cells: [
        { v: isEn ? 'TOTAL' : 'សរុប', s: STYLE.TOTAL_LABEL, colSpan: 2 },
        { f: `SUM(C5:C${endRow})`, v: sumQty, s: STYLE.TOTAL_LABEL },
        { f: `SUM(D5:D${endRow})`, v: Number(sumTopSales.toFixed(2)), s: STYLE.TOTAL_USD },
      ],
    });
  }

  const blob = buildXlsxBlob([
    {
      name: isEn ? 'Sales_Orders' : 'របាយការណ៍លក់',
      rows: ordersRows,
      colWidths: [15, 21, 12, 18, 14, 13, 10, 36, 13, 13, 15],
      freezeRow: 4,
    },
    {
      name: isEn ? 'Top_Items' : 'មុខទំនិញលក់ដាច់',
      rows: topRows,
      colWidths: [10, 34, 15, 18],
      freezeRow: 4,
    },
  ]);

  const slug = buildFileSlug(brandTitle);
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerFileDownload(blob, `${slug}-sales-report-${dateTag}.xlsx`);
}

