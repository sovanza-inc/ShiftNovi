// End-to-end check of document requests (D7): admin requests, staff uploads, admin rejects then accepts.
// Adds data but does not reseed. Run: pnpm e2e doc-requests (needs the dev server and tunnel).
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "puppeteer-core";
import { clickAndWait, expect, go, launch, OUT, run, screenshots, session, text } from "./helpers";

const shot = screenshots("req");

async function personUrl(page: Page, name: string) {
  await go(page, `/people?q=${encodeURIComponent(name.split(" ")[0])}`);
  const href = await page.evaluate((n) => [...document.querySelectorAll<HTMLAnchorElement>("main a[href^='/people/']")].find((a) => a.textContent?.includes(n))?.getAttribute("href"), name);
  if (!href) throw new Error(`No person ${name}`);
  return href.replace(/\/personal$/, "");
}

async function main() {
  const pdf = join(OUT, "e2e-request.pdf");
  writeFileSync(pdf, "%PDF-1.4\n%%EOF\n");
  const label = `E2E Police check ${Date.now()}`;

  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");
  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");
  const base = `${await personUrl(asad, "Sarah Nguyen")}/documents`;

  // Admin sends the request.
  await go(asad, `${base}?doc=request`);
  await asad.type('[role="dialog"] input[name="name"]', label);
  await asad.click('[role="dialog"] form button[type="submit"]');
  await asad.waitForFunction(() => document.body.innerText.includes("Request sent"), { timeout: 60_000 });
  await go(asad, base);
  let t = await text(asad);
  expect(t.includes(label) && t.includes("Requested"), "Request listed on the profile as Requested");
  await shot(asad, "requested");

  // Staff sees it and uploads.
  await go(sarah, "/me/documents");
  t = await text(sarah);
  expect(t.includes(label), "Staff sees the request in My documents");
  const card = await sarah.evaluateHandle(
    (l) => [...document.querySelectorAll("main div")].find((d) => d.textContent?.includes(l) && d.querySelector('input[type="file"]') && d.querySelectorAll('input[type="file"]').length === 1),
    label,
  );
  const input = (await (card as import("puppeteer-core").JSHandle).asElement()?.$('input[type="file"]'))!;
  await input.uploadFile(pdf);
  await (await (card as import("puppeteer-core").JSHandle).asElement()!.$('button[type="submit"]'))!.click();
  await sarah.waitForFunction(() => document.body.innerText.includes("Uploaded, to review"), { timeout: 60_000 });
  await shot(sarah, "uploaded");

  // Admin rejects with a reason, staff re-uploads, admin accepts.
  await go(asad, base);
  t = await text(asad);
  expect(t.includes("Uploaded, to review"), "Request shows as uploaded");
  await asad.evaluate((l) => {
    const li = [...document.querySelectorAll("li")].find((x) => x.textContent?.includes(l))!;
    li.querySelector("summary")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  }, label);
  await asad.type(`li input[name="reason"]`, "Photo is blurry");
  await clickAndWait(asad, `li details form button`);
  await go(asad, base);
  t = await text(asad);
  expect(t.includes("Rejected, re-upload needed") && t.includes("Photo is blurry"), "Rejection recorded with reason");

  await go(sarah, "/me/documents");
  t = await text(sarah);
  expect(t.includes("Rejected: Photo is blurry"), "Staff sees the rejection reason");
  const card2 = await sarah.evaluateHandle((l) => [...document.querySelectorAll("main div")].find((d) => d.textContent?.includes(l) && d.querySelectorAll('input[type="file"]').length === 1), label);
  await (await (card2 as import("puppeteer-core").JSHandle).asElement()!.$('input[type="file"]'))!.uploadFile(pdf);
  await (await (card2 as import("puppeteer-core").JSHandle).asElement()!.$('button[type="submit"]'))!.click();
  await sarah.waitForFunction(() => document.body.innerText.includes("Uploaded, to review"), { timeout: 60_000 });

  await go(asad, base);
  await Promise.all([
    asad.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).catch(() => null),
    asad.evaluate((l) => {
      const li = [...document.querySelectorAll("li")].find((x) => x.textContent?.includes(l))!;
      [...li.querySelectorAll("button")].find((b) => b.textContent?.includes("Accept"))!.click();
    }, label),
  ]);
  await new Promise((r) => setTimeout(r, 2500));
  await go(asad, base);
  t = await text(asad);
  const stillOpen = await asad.evaluate((l) => [...document.querySelectorAll("li")].some((x) => x.textContent?.includes(l) && /Requested|to review|re-upload/.test(x.textContent)), label);
  expect(!stillOpen, "Accepted request leaves the open requests list");
  expect(t.includes(label) && t.includes("Verified"), "Accepted upload is a verified document");
  await shot(asad, "accepted");
  await browser.close();
  console.log("doc-requests: OK");
}

run(main);
