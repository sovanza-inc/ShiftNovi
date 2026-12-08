// Dependency-free Excel (.xlsx) and PDF writers for report tables. Pure functions so they can be unit-tested;
// the export route decides the format. Text is never treated as a formula (Excel inline strings), and PDF text
// is escaped, so names and notes from the database can't inject anything into either file.
import { crc32 } from "node:zlib";

export type TableColumn = { key: string; label: string; numeric?: boolean };
export type TableData = {
  title: string;
  /** Second line under the title, e.g. the period and when it was generated. */
  subtitle?: string;
  columns: TableColumn[];
  rows: Record<string, string | number>[];
  totals?: Record<string, string | number>;
  note?: string;
};

/* ───────────────────────────── Excel ───────────────────────────── */

const xml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // Control characters are not allowed in XML 1.0.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

/** A1-style column letters: 0 → A, 26 → AA. */
export const colName = (i: number) => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

const sheetName = (s: string) =>
  xml(
    s
      .replace(/[[\]:*?/\\]/g, " ")
      .trim()
      .slice(0, 31) || "Report",
  );

function cell(ref: string, v: string | number | undefined, style: number) {
  if (v === undefined || v === "") return style ? `<c r="${ref}" s="${style}"/>` : "";
  if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"${style ? ` s="${style}"` : ""}><v>${v}</v></c>`;
  return `<c r="${ref}" t="inlineStr"${style ? ` s="${style}"` : ""}><is><t xml:space="preserve">${xml(String(v))}</t></is></c>`;
}

function sheetXml(t: TableData) {
  const rows: string[] = [];
  let r = 1;
  rows.push(`<row r="${r}">${cell(`A${r}`, t.title, 3)}</row>`);
  r++;
  if (t.subtitle) {
    rows.push(`<row r="${r}">${cell(`A${r}`, t.subtitle, 0)}</row>`);
    r++;
  }
  r++; // blank spacer row
  const headerRow = r;
  rows.push(`<row r="${r}">${t.columns.map((c, i) => cell(`${colName(i)}${r}`, c.label, 1)).join("")}</row>`);
  r++;
  for (const row of t.rows) {
    rows.push(`<row r="${r}">${t.columns.map((c, i) => cell(`${colName(i)}${r}`, row[c.key], 0)).join("")}</row>`);
    r++;
  }
  if (t.totals) {
    rows.push(`<row r="${r}">${t.columns.map((c, i) => cell(`${colName(i)}${r}`, t.totals![c.key], 2)).join("")}</row>`);
    r++;
  }
  if (t.note) {
    r++;
    rows.push(`<row r="${r}">${cell(`A${r}`, t.note, 0)}</row>`);
  }
  // Column widths from the longest value (capped), so the sheet is readable without resizing.
  const cols = t.columns
    .map((c, i) => {
      const longest = Math.max(c.label.length, ...t.rows.map((x) => String(x[c.key] ?? "").length), 4);
      return `<col min="${i + 1}" max="${i + 1}" width="${Math.min(longest + 3, 48)}" customWidth="1"/>`;
    })
    .join("");
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${cols}</cols><sheetData>${rows.join("")}</sheetData></worksheet>`
  );
}

const STYLES =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  `<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>` +
  `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF092D72"/><bgColor indexed="64"/></patternFill></fill></fills>` +
  `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  // 0 normal, 1 header, 2 totals (bold), 3 title
  `<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>` +
  `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
  `</styleSheet>`;

/** A zip with every entry stored (no compression): valid, tiny to implement, and fine for report-sized files. */
function zip(entries: { name: string; data: Buffer }[]) {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  // Fixed timestamp (2026-01-01 00:00) keeps output deterministic.
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const e of entries) {
    const name = Buffer.from(e.name, "utf8");
    const crc = crc32(e.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(0, 8); // stored
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(e.data.length, 18);
    local.writeUInt32LE(e.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, e.data);

    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(0, 10);
    c.writeUInt16LE(dosTime, 12);
    c.writeUInt16LE(dosDate, 14);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(e.data.length, 20);
    c.writeUInt32LE(e.data.length, 24);
    c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(offset, 42);
    central.push(c, name);
    offset += 30 + name.length + e.data.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}

export function toXlsx(t: TableData): Buffer {
  const text = (s: string) => Buffer.from(s, "utf8");
  return zip([
    {
      name: "[Content_Types].xml",
      data: text(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
      ),
    },
    {
      name: "_rels/.rels",
      data: text(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      ),
    },
    {
      name: "xl/workbook.xml",
      data: text(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${sheetName(t.title)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      ),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: text(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      ),
    },
    { name: "xl/styles.xml", data: text(STYLES) },
    { name: "xl/worksheets/sheet1.xml", data: text(sheetXml(t)) },
  ]);
}

/* ───────────────────────────── PDF ───────────────────────────── */

// A4 landscape in PDF points.
const PAGE_W = 842;
const PAGE_H = 595;
const MARGIN = 36;
const FONT = 7.5;
const ROW_H = 15;

/** Approximate Helvetica advance widths (per 1000 em) by character class; enough to size and truncate columns. */
function charW(ch: string) {
  if ("il.,:;'|!jI ".includes(ch)) return 0.28;
  if ("tfr()[]-/".includes(ch)) return 0.34;
  if ("mwMW".includes(ch)) return 0.82;
  if (ch >= "A" && ch <= "Z") return 0.68;
  return 0.54;
}
const textW = (s: string, size: number) => [...s].reduce((n, ch) => n + charW(ch), 0) * size;

/** WinAnsi-safe text: anything outside Latin-1 becomes "?", control characters are dropped. */
const latin1 = (s: string) => [...s].map((ch) => (ch.charCodeAt(0) < 32 ? "" : ch.charCodeAt(0) > 255 ? "?" : ch)).join("");
const pdfStr = (s: string) => latin1(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

function fit(s: string, width: number, size: number) {
  const t = latin1(s);
  if (textW(t, size) <= width) return t;
  let out = t;
  while (out.length > 1 && textW(`${out}...`, size) > width) out = out.slice(0, -1);
  return `${out.trimEnd()}...`;
}

export function toPdf(t: TableData): Buffer {
  const usable = PAGE_W - MARGIN * 2;
  // Column widths in proportion to their content, then scaled to the page width.
  const want = t.columns.map((c) => Math.min(Math.max(textW(c.label, FONT), ...t.rows.slice(0, 200).map((r) => textW(String(r[c.key] ?? ""), FONT))) + 10, 200));
  const total = want.reduce((a, b) => a + b, 0);
  const widths = want.map((w) => (w / total) * usable);
  const x: number[] = [];
  widths.reduce((pos, w) => (x.push(pos), pos + w), MARGIN);

  const body: Record<string, string | number>[] = [...t.rows];
  if (t.totals) body.push(t.totals);

  const pages: string[] = [];
  let ops: string[] = [];
  let y = 0;
  const startPage = () => {
    ops = [];
    ops.push(`BT /F2 14 Tf ${MARGIN} ${PAGE_H - MARGIN} Td (${pdfStr(t.title)}) Tj ET`);
    if (t.subtitle) ops.push(`BT /F1 9 Tf 0.35 0.4 0.5 rg ${MARGIN} ${PAGE_H - MARGIN - 15} Td (${pdfStr(t.subtitle)}) Tj 0 g ET`);
    y = PAGE_H - MARGIN - 40;
    // Header band
    ops.push(`0.035 0.176 0.447 rg ${MARGIN} ${y - 4} ${usable} ${ROW_H} re f`);
    t.columns.forEach((c, i) => {
      const label = fit(c.label, widths[i] - 8, FONT);
      const tx = c.numeric ? x[i] + widths[i] - 4 - textW(label, FONT) : x[i] + 4;
      ops.push(`BT /F2 ${FONT} Tf 1 g ${tx.toFixed(1)} ${y} Td (${pdfStr(label)}) Tj 0 g ET`);
    });
    y -= ROW_H;
  };
  const endPage = () => {
    pages.push(ops.join("\n"));
  };

  startPage();
  body.forEach((row, ri) => {
    if (y < MARGIN + ROW_H) {
      endPage();
      startPage();
    }
    const isTotal = t.totals && ri === body.length - 1;
    if (ri % 2 === 1 && !isTotal) ops.push(`0.95 0.96 0.98 rg ${MARGIN} ${y - 4} ${usable} ${ROW_H} re f`);
    t.columns.forEach((c, i) => {
      const raw = row[c.key];
      const val = fit(raw === undefined ? "" : String(raw), widths[i] - 8, FONT);
      const tx = c.numeric ? x[i] + widths[i] - 4 - textW(val, FONT) : x[i] + 4;
      ops.push(`BT /${isTotal ? "F2" : "F1"} ${FONT} Tf 0 g ${tx.toFixed(1)} ${y} Td (${pdfStr(val)}) Tj ET`);
    });
    y -= ROW_H;
  });
  if (t.note) {
    if (y < MARGIN + ROW_H * 2) {
      endPage();
      startPage();
    }
    y -= 6;
    ops.push(`BT /F1 8 Tf 0.35 0.4 0.5 rg ${MARGIN} ${y} Td (${pdfStr(fit(t.note, usable, 8))}) Tj 0 g ET`);
  }
  endPage();

  // Page footers with numbers.
  const n = pages.length;
  const streams = pages.map((p, i) => `${p}\nBT /F1 7 Tf 0.5 g ${PAGE_W - MARGIN - 40} ${MARGIN - 16} Td (Page ${i + 1} of ${n}) Tj 0 g ET`);

  // Objects: 1 catalog, 2 pages, 3 Helvetica, 4 Helvetica-Bold, then page + content pairs.
  const objs: string[] = [];
  objs[1] = `<< /Type /Catalog /Pages 2 0 R >>`;
  objs[2] = `<< /Type /Pages /Count ${n} /Kids [${streams.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}] >>`;
  objs[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
  objs[4] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`;
  streams.forEach((s, i) => {
    objs[5 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`;
    objs[6 + i * 2] = `<< /Length ${Buffer.byteLength(s, "latin1")} >>\nstream\n${s}\nendstream`;
  });

  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "latin1")];
  const offsets: number[] = [];
  let pos = parts[0].length;
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = pos;
    const b = Buffer.from(`${i} 0 obj\n${objs[i]}\nendobj\n`, "latin1");
    parts.push(b);
    pos += b.length;
  }
  const xref = [`xref\n0 ${objs.length}\n0000000000 65535 f \n`, ...offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`)].join("");
  parts.push(Buffer.from(`${xref}trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF\n`, "latin1"));
  return Buffer.concat(parts);
}
