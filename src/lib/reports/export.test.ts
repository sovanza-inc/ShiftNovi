import { inflateRawSync, crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { colName, type TableData, toPdf, toXlsx } from "./export";

const data: TableData = {
  title: "Documents report",
  subtitle: "As at 8 Dec 2026",
  columns: [
    { key: "person", label: "Person" },
    { key: "hours", label: "Hours", numeric: true },
  ],
  rows: [
    { person: 'Sarah <Nguyen> & "Co"', hours: 12.5 },
    { person: '=HYPERLINK("http://evil")', hours: 3 },
    { person: "Zoë (ünïcode) 日本", hours: 0 },
  ],
  totals: { person: "Total", hours: 15.5 },
  note: "Confidential documents are not shown.",
};

/** Read the stored zip back: names, data, and a CRC check per entry. */
function unzip(buf: Buffer) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    const lNameLen = buf.readUInt16LE(off + 26);
    let d = buf.subarray(off + 30 + lNameLen, off + 30 + lNameLen + size);
    if (method === 8) d = inflateRawSync(d);
    expect(crc32(d)).toBe(crc);
    out[name] = d.toString("utf8");
    p += 46 + nameLen;
  }
  return out;
}

describe("colName", () => {
  it("maps indexes to spreadsheet letters", () => {
    expect([0, 25, 26, 27, 51, 52, 701, 702].map(colName)).toEqual(["A", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"]);
  });
});

describe("toXlsx", () => {
  const files = unzip(toXlsx(data));
  it("contains the parts Excel requires", () => {
    expect(Object.keys(files).sort()).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml"]);
  });
  it("writes numbers as numbers and text as inline strings", () => {
    const sheet = files["xl/worksheets/sheet1.xml"];
    expect(sheet).toContain("<v>12.5</v>");
    expect(sheet).toContain('t="inlineStr"');
  });
  it("escapes markup and never writes a formula", () => {
    const sheet = files["xl/worksheets/sheet1.xml"];
    expect(sheet).toContain("Sarah &lt;Nguyen&gt; &amp; &quot;Co&quot;");
    expect(sheet).not.toContain("<f>");
    expect(sheet).toContain("=HYPERLINK");
  });
  it("is well-formed XML in every part", () => {
    for (const [name, xmlText] of Object.entries(files)) {
      expect(xmlText.startsWith("<?xml"), name).toBe(true);
      const stack: string[] = [];
      for (const m of xmlText.replace(/<\?[\s\S]*?\?>/g, "").matchAll(/<(\/?)([A-Za-z][\w:]*)((?:"[^"]*"|[^>"])*?)(\/?)>/g)) {
        const [, closing, tag, , selfClosing] = m;
        if (selfClosing) continue;
        if (closing) expect(stack.pop(), name).toBe(tag);
        else stack.push(tag);
      }
      expect(stack, name).toEqual([]);
    }
  });
});

describe("toPdf", () => {
  const buf = toPdf(data);
  const text = buf.toString("latin1");
  it("is framed as a PDF", () => {
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
  });
  it("has an xref table whose offsets point at their objects", () => {
    const start = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe("xref");
    const entries = [...text.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(entries.length).toBeGreaterThan(4);
    entries.forEach((off, i) => expect(text.slice(off, off + 7)).toBe(`${i + 1} 0 obj`));
  });
  it("escapes parentheses and keeps text out of the page structure", () => {
    expect(text).toContain("Zoë \\(ünïcode\\) ??");
  });
  it("paginates long reports with page numbers", () => {
    const big: TableData = { ...data, rows: Array.from({ length: 120 }, (_, i) => ({ person: `Person ${i}`, hours: i })) };
    const t = toPdf(big).toString("latin1");
    const pages = (t.match(/\/Type \/Page /g) ?? []).length;
    expect(pages).toBeGreaterThan(2);
    expect(t).toContain(`Page ${pages} of ${pages}`);
  });
});
