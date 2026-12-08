// End-to-end check of bulk document upload (People → Documents → Bulk upload). Additive: it creates a few documents
// carrying a unique name prefix on Sarah Nguyen's profile and removes them again. It does not reseed.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "dotenv";
import { Client } from "pg";
import type { Page } from "puppeteer-core";
import { expect, go, launch, OUT, run, screenshots, session, text } from "./helpers";

config({ path: ".env.local", quiet: true });
const shot = screenshots("bulk");

async function personUrl(page: Page, name: string) {
  await go(page, `/people?q=${encodeURIComponent(name.split(" ")[0])}`);
  const href = await page.evaluate((n) => [...document.querySelectorAll<HTMLAnchorElement>("main a[href^='/people/']")].find((a) => a.textContent?.includes(n))?.getAttribute("href"), name);
  if (!href) throw new Error(`No person ${name}`);
  return href.replace(/\/personal$/, "");
}

/** Clear this run's documents straight from the database (only rows carrying this run's unique prefix). */
async function cleanup(stamp: number) {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.bypass_rls', 'on', true)");
    const d = await c.query("delete from documents where name like $1", [`E2E Bulk % ${stamp}`]);
    await c.query("commit");
    return d.rowCount ?? 0;
  } finally {
    await c.end();
  }
}

// Plain string, evaluated in the page (compiled functions reference helpers that don't exist there).
const CLICK_UPLOAD = String.raw`[...document.querySelectorAll('[role="dialog"] button')].find((b) => /^Upload \d+ files?$/.test((b.textContent || '').trim())).click()`;

async function main() {
  const stamp = Date.now();
  const f = (n: string) => join(OUT, `E2E_Bulk_${n}_${stamp}`);
  const pdf = "%PDF-1.4\n%%EOF\n";
  const files = { alpha: `${f("alpha")}.pdf`, beta: `${f("beta")}.pdf`, fake: `${f("fake")}.pdf`, txt: `${f("notes")}.txt` };
  writeFileSync(files.alpha, pdf);
  writeFileSync(files.beta, pdf);
  writeFileSync(files.fake, "MZ\x90\x00 this is not a pdf");
  writeFileSync(files.txt, "plain text is not an allowed type");

  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");
  const base = `${await personUrl(asad, "Sarah Nguyen")}/documents`;
  try {
    await go(asad, `${base}?doc=bulk`);
    expect((await text(asad)).includes("Bulk upload"), "Bulk upload drawer opens");

    // Pick four files: names come from the filenames; the .txt is rejected before any upload.
    await (await asad.$('[role="dialog"] input[type="file"]'))!.uploadFile(files.alpha, files.beta, files.fake, files.txt);
    await asad.waitForFunction(() => document.querySelectorAll('[role="dialog"] ul[aria-label="Files to upload"] li').length === 4, { timeout: 30_000 });
    const names = await asad.$$eval('[role="dialog"] ul[aria-label="Files to upload"] input:not([type="date"])', (is) => is.map((i) => (i as HTMLInputElement).value));
    expect(names[0] === `E2E Bulk alpha ${stamp}`, "Document name is taken from the file name");
    expect((await text(asad)).includes("Not a PDF, JPG, PNG, HEIC, DOCX or XLSX file."), "A disallowed file type is flagged straight away");

    // Starting without a category is refused.
    await asad.evaluate(CLICK_UPLOAD);
    await asad.waitForFunction(() => document.body.innerText.includes("Choose a category"), { timeout: 30_000 });
    expect(true, "Uploading without a category is refused");

    // Rename the second file and give the first an expiry date.
    const beta = (await asad.$$('[role="dialog"] ul[aria-label="Files to upload"] input:not([type="date"])'))[1];
    await beta.click({ count: 3 });
    await beta.type(`E2E Bulk renamed ${stamp}`);
    await asad.evaluate(`(() => {
      const d = document.querySelector('[role="dialog"] ul[aria-label="Files to upload"] li input[type="date"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(d, "2031-06-30");
      d.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    const qual = await asad.$$eval('[role="dialog"] select[aria-label="Category for all documents"] option', (os) => (os.find((o) => o.textContent === "Qualifications") as HTMLOptionElement).value);
    await asad.select('[role="dialog"] select[aria-label="Category for all documents"]', qual);
    await shot(asad, "queue");

    await asad.evaluate(CLICK_UPLOAD);
    await asad.waitForFunction(() => /2 of 4 uploaded/.test(document.body.innerText), { timeout: 180_000 });
    let t = await text(asad);
    expect(t.includes("2 of 4 uploaded"), "Two valid files upload");
    // Files go one at a time, so the third (the fake PDF) is still in flight when the count first reads 2 of 4.
    await asad.waitForFunction(() => document.body.innerText.includes("That file isn't a valid PDF."), { timeout: 180_000 });
    t = await text(asad);
    expect(t.includes("That file isn't a valid PDF."), "A renamed non-PDF is refused by the server and reported on its row");
    await shot(asad, "uploaded");

    // Done → the profile lists the new documents; the failed file made none.
    await Promise.all([
      asad.waitForNavigation({ waitUntil: "load", timeout: 120_000 }),
      asad.evaluate(`[...document.querySelectorAll('[role="dialog"] a')].find((a) => a.textContent.trim() === "Done").click()`),
    ]);
    t = await text(asad);
    expect(t.includes("Documents uploaded."), "Profile confirms the upload");
    expect(t.includes(`E2E Bulk alpha ${stamp}`) && t.includes(`E2E Bulk renamed ${stamp}`), "Both uploaded documents are listed, one under its edited name");
    expect(!t.includes(`E2E Bulk fake ${stamp}`) && !t.includes(`E2E Bulk notes ${stamp}`), "Rejected files created no documents");
    expect(/Expires 30 June 2031/.test(t), "The expiry date set on a row is saved");
    await shot(asad, "profile");
  } finally {
    const n = await cleanup(stamp).catch((e) => `error: ${e}`);
    console.log("cleanup:", n);
    expect(typeof n === "number", "Cleanup: test documents removed");
    await browser.close();
  }
  console.log("doc-bulk: OK");
}

run(main);
