// End-to-end check of the Documents report and its CSV / Excel / PDF exports. Read-only; does not reseed.
import { inflateRawSync } from "node:zlib";
import { expect, go, launch, run, screenshots, session, text } from "./helpers";

const shot = screenshots("docx");

/** Fetch an export with the signed-in browser session and return its status, headers and bytes. */
async function download(page: import("puppeteer-core").Page, path: string) {
  const r = await page.evaluate(async (u) => {
    const res = await fetch(u);
    const buf = new Uint8Array(await res.arrayBuffer());
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { status: res.status, type: res.headers.get("content-type") ?? "", disp: res.headers.get("content-disposition") ?? "", b64: btoa(bin) };
  }, path);
  return { ...r, bytes: Buffer.from(r.b64, "base64") };
}

function zipEntries(buf: Buffer) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString();
    const data = buf.subarray(off + 30 + buf.readUInt16LE(off + 26), off + 30 + buf.readUInt16LE(off + 26) + size);
    out[name] = (method === 8 ? inflateRawSync(data) : data).toString("utf8");
    p += 46 + nameLen;
  }
  return out;
}

async function main() {
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");

  await go(asad, "/reports");
  expect((await text(asad)).includes("Documents"), "Documents report is listed on the Reports page");

  await go(asad, "/reports/documents");
  let t = await text(asad);
  expect(t.includes("Documents report") && t.includes("First aid certificate") && t.includes("Expiry status"), "Documents report shows rows and columns");
  expect(t.includes("PDF") && t.includes("Excel") && t.includes("Export CSV"), "Export buttons for PDF, Excel and CSV");
  await shot(asad, "report");

  // Status filter: only expired documents.
  await go(asad, "/reports/documents?docStatus=expired");
  t = await text(asad);
  expect(!t.includes("First aid certificate"), "Expired filter hides documents that are not expired");

  const csv = await download(asad, "/reports/documents/export");
  expect(csv.status === 200 && csv.type.startsWith("text/csv") && csv.disp.endsWith('.csv"'), "CSV export downloads");
  expect(csv.bytes.toString("utf8").includes("First aid certificate"), "CSV contains the documents");

  const xlsx = await download(asad, "/reports/documents/export?format=xlsx");
  expect(xlsx.status === 200 && xlsx.type.includes("spreadsheetml") && xlsx.disp.endsWith('.xlsx"'), "Excel export downloads");
  const parts = zipEntries(xlsx.bytes);
  expect(Boolean(parts["xl/worksheets/sheet1.xml"]) && parts["xl/worksheets/sheet1.xml"].includes("First aid certificate"), "Excel workbook contains the documents");

  const pdf = await download(asad, "/reports/documents/export?format=pdf");
  const pdfText = pdf.bytes.toString("latin1");
  expect(pdf.status === 200 && pdf.type === "application/pdf" && pdfText.startsWith("%PDF-1.4") && pdfText.trimEnd().endsWith("%%EOF"), "PDF export downloads");
  expect(pdfText.includes("First aid certificate"), "PDF contains the documents");

  const bad = await download(asad, "/reports/documents/export?format=exe");
  expect(bad.status === 400, "Unknown export format is refused");

  // Other reports gain Excel and PDF too.
  const ts = await download(asad, "/reports/timesheet/export?format=xlsx");
  expect(ts.status === 200 && ts.bytes.subarray(0, 2).toString() === "PK", "Timesheet report exports to Excel");

  // Staff can't use the report.
  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");
  await go(sarah, "/me");
  const denied = await download(sarah, "/reports/documents/export?format=xlsx");
  expect(denied.status !== 200 || !denied.type.includes("spreadsheetml"), "Staff can't download the documents report");

  await browser.close();
  console.log("doc-export: OK");
}

run(main);
