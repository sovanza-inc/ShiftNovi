// End-to-end check of the per-form submissions export (CSV, Excel, PDF). Read-only; does not reseed.
import { expect, go, launch, run, screenshots, session, text } from "./helpers";

const shot = screenshots("formx");

async function fetchIt(page: import("puppeteer-core").Page, path: string) {
  return page.evaluate(async (u) => {
    const res = await fetch(u);
    const buf = new Uint8Array(await res.arrayBuffer());
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { status: res.status, type: res.headers.get("content-type") ?? "", disp: res.headers.get("content-disposition") ?? "", b64: btoa(bin) };
  }, path);
}

async function main() {
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");

  await go(asad, "/forms?view=templates");
  const links = await asad.$$eval('a[href^="/forms/templates/"]', (as) => as.map((a) => a.getAttribute("href") ?? "").filter((h) => /[0-9a-f-]{36}$/.test(h)));
  expect(links.length > 0, "Templates are listed");
  // Prefer a template that has submissions; the CSV tells us.
  let id = "";
  let csv = "";
  for (const href of links) {
    const tid = href.split("/").pop()!;
    const r = await fetchIt(asad, `/forms/export?template=${tid}`);
    const body = Buffer.from(r.b64, "base64").toString("utf8");
    if (r.status === 200 && body.split("\r\n").filter(Boolean).length > 1) {
      id = tid;
      csv = body;
      break;
    }
    if (!id && r.status === 200) id = tid;
  }
  expect(Boolean(id), "A template can be exported");

  await go(asad, `/forms/templates/${id}`);
  const t = await text(asad);
  expect(t.includes("PDF") && t.includes("Excel") && t.includes("CSV"), "Template page has export buttons");
  await shot(asad, "template");

  const r = await fetchIt(asad, `/forms/export?template=${id}`);
  expect(r.status === 200 && r.type.startsWith("text/csv") && r.disp.endsWith('.csv"'), "CSV export downloads");
  const head = (csv || Buffer.from(r.b64, "base64").toString("utf8")).split("\r\n")[0];
  expect(head.includes("Employee") && head.includes("Status") && head.includes("Review note"), "CSV has the standard columns");

  const x = await fetchIt(asad, `/forms/export?template=${id}&format=xlsx`);
  expect(x.status === 200 && x.type.includes("spreadsheetml") && Buffer.from(x.b64, "base64").subarray(0, 2).toString() === "PK", "Excel export downloads");
  const p = await fetchIt(asad, `/forms/export?template=${id}&format=pdf`);
  expect(p.status === 200 && Buffer.from(p.b64, "base64").toString("latin1").startsWith("%PDF-1.4"), "PDF export downloads");

  expect((await fetchIt(asad, "/forms/export?template=nope")).status === 400, "A bad form id is refused");
  expect((await fetchIt(asad, `/forms/export?template=${id}&format=exe`)).status === 400, "An unknown format is refused");
  expect((await fetchIt(asad, "/forms/export?template=00000000-0000-0000-0000-000000000000")).status === 404, "An unknown form is not found");

  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");
  await go(sarah, "/me");
  const denied = await fetchIt(sarah, `/forms/export?template=${id}`);
  expect(denied.status !== 200 || !denied.type.startsWith("text/csv"), "Staff can't export form submissions");

  await browser.close();
  console.log("form-export: OK");
}

run(main);
