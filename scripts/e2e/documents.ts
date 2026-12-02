// End-to-end check of People → Documents and My documents (lead spec D7). Run on a fresh seed; it changes data.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ElementHandle, Page } from "puppeteer-core";
import { clickAndWait, expect, go, launch, OUT, run, screenshots, session, text } from "./helpers";

const shot = screenshots("doc");

async function personUrl(page: Page, name: string) {
  await go(page, `/people?q=${encodeURIComponent(name.split(" ")[0])}`);
  const href = await page.evaluate((n) => [...document.querySelectorAll<HTMLAnchorElement>("main a[href^='/people/']")].find((a) => a.textContent?.includes(n))?.getAttribute("href"), name);
  if (!href) throw new Error(`No person ${name}`);
  return href.replace(/\/personal$/, "");
}

async function submitDrawer(page: Page) {
  await page.click('[role="dialog"] form button[type="submit"]');
  await new Promise((r) => setTimeout(r, 800));
  await page.waitForFunction(() => !document.querySelector('[role="dialog"] form button[type="submit"]')?.hasAttribute("disabled"), { timeout: 120_000 }).catch(() => null);
}

async function main() {
  const pdf = join(OUT, "e2e-licence.pdf");
  const fake = join(OUT, "e2e-fake.pdf");
  writeFileSync(pdf, "%PDF-1.4\n%%EOF\n");
  writeFileSync(fake, "MZ\x90\x00 not a pdf");

  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");

  // Sarah's documents: summary cards and list.
  const sarah = await personUrl(asad, "Sarah Nguyen");
  await go(asad, `${sarah}/documents`);
  let t = await text(asad);
  expect(t.includes("Employment contract") && t.includes("First aid certificate") && t.includes("Expiring soon"), "Documents list with expiry status");
  expect(/3\s*Total documents/.test(t) && /1\s*Expiring soon/.test(t), "Summary cards count total and expiring");
  await shot(asad, "list");

  // Add a document; a renamed file is refused.
  await go(asad, `${sarah}/documents?doc=new`);
  await asad.type('[role="dialog"] input[name="name"]', "White Card");
  const catId = await asad.$eval('[role="dialog"] select[name="categoryId"]', (s) => [...(s as HTMLSelectElement).options].find((o) => o.text === "Qualifications")!.value);
  await asad.select('[role="dialog"] select[name="categoryId"]', catId);
  await asad.$eval('[role="dialog"] input[name="expiryDate"]', (i) => ((i as HTMLInputElement).value = "2030-01-31"));
  const input = (await asad.$('[role="dialog"] input[name="file"]')) as ElementHandle<HTMLInputElement>;
  await input.uploadFile(fake);
  await submitDrawer(asad);
  expect((await text(asad)).includes("isn't a valid PDF"), "Renamed non-PDF file refused");
  expect((await asad.$eval('[role="dialog"] input[name="name"]', (i) => (i as HTMLInputElement).value)) === "White Card", "Typed values kept after an error");
  await input.uploadFile(pdf);
  await shot(asad, "add");
  await submitDrawer(asad);
  await asad.waitForFunction(() => document.body.innerText.includes("Document added."), { timeout: 120_000 });
  t = await text(asad);
  expect(t.includes("White Card") && /4\s*Total documents/.test(t), "Document added and counted");
  await shot(asad, "added_detail");

  // Confidential: visible to admins, hidden from managers (page and download).
  const noah = await personUrl(asad, "Noah Williams");
  await go(asad, `${noah}/documents`);
  expect((await text(asad)).includes("Police check"), "Admin sees the confidential police check");
  const policeId = await asad.evaluate(
    () =>
      [...document.querySelectorAll("main li")]
        .find((r) => r.textContent?.includes("Police check"))
        ?.querySelector("a")
        ?.getAttribute("href")
        ?.split("doc=")[1],
  );
  const status = await asad.evaluate(async (id) => (await fetch(`/documents/${id}`)).status, policeId);
  expect(status === 200, "Admin can download it");

  // Verification of Noah's visa.
  await clickAndWait(asad, 'main li a[href*="doc="]');
  if ((await text(asad)).includes("Student visa")) {
    await clickAndWait(asad, "button::-p-text(Mark verified)");
    expect((await text(asad)).includes("Verified by Asad Khan"), "Document verified with who and when");
  } else expect(false, "Student visa opens first (expired documents sort first)");
  await shot(asad, "verified");

  const priya = await session(browser, "priya@acmecleaning.com.au");
  await go(priya, `${noah}/documents`);
  t = await text(priya);
  expect(!t.includes("Police check") && t.includes("visible to admins only"), "Manager doesn't see the confidential document");
  const mgrStatus = await priya.evaluate(async (id) => (await fetch(`/documents/${id}`)).status, policeId);
  expect(mgrStatus === 404, "Manager can't download it either");

  // Sarah signs and acknowledges her own documents.
  const me = await session(browser, "sarah.nguyen@acmecleaning.com.au");
  await go(me, "/me/documents");
  t = await text(me);
  expect(t.includes("2 need your attention") && t.includes("Awaiting signature"), "My documents shows what needs action");
  await shot(me, "mine");
  const signForm = "form[data-action-form]";
  await me.type(`${signForm} input[name="signature"]`, "Someone Else");
  await me.click(`${signForm} input[name="agree"]`);
  await me.click(`${signForm} button[type="submit"]`);
  await me.waitForFunction(() => document.body.innerText.includes("Type your full name exactly"), { timeout: 60_000 });
  expect(true, "Signature must match the person's name");
  await me.$eval(`${signForm} input[name="signature"]`, (i) => ((i as HTMLInputElement).value = ""));
  await me.type(`${signForm} input[name="signature"]`, "Sarah Nguyen");
  if (!(await me.$eval(`${signForm} input[name="agree"]`, (i) => (i as HTMLInputElement).checked))) await me.click(`${signForm} input[name="agree"]`);
  await me.click(`${signForm} button[type="submit"]`);
  await me.waitForFunction(() => document.body.innerText.includes("Signed “Sarah Nguyen”"), { timeout: 60_000 });
  await clickAndWait(me, "button::-p-text(I've read this)");
  t = await text(me);
  expect(t.includes("Signed “Sarah Nguyen”") && t.includes("Acknowledged"), "Signed and acknowledged");
  await shot(me, "signed");

  await go(asad, `${sarah}/documents`);
  t = await text(asad);
  expect(t.includes("Signed") && t.includes("Acknowledged"), "Admin sees signature and acknowledgement");

  // Settings: custom category.
  await go(asad, "/settings/documents");
  await asad.type('form[data-action-form] input[name="name"]', "Vehicle documents");
  await asad.click('form[data-action-form] button[type="submit"]');
  await asad.waitForFunction(() => document.body.innerText.includes("Vehicle documents added."), { timeout: 60_000 });
  expect(true, "Custom category added");
  await shot(asad, "settings");

  await browser.close();
}

run(main);
