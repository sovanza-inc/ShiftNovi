// End-to-end check of required documents on the roster (lead spec D7). Additive: it creates two requirements scoped
// to a unique shift role plus a few shifts, and removes them again. It does not reseed.
import { config } from "dotenv";
import { Client } from "pg";
import type { Page } from "puppeteer-core";
import { expect, go, launch, run, screenshots, session, setValue, submitAndRead, text } from "./helpers";

config({ path: ".env.local", quiet: true });
const shot = screenshots("rdoc");
// Settings → Documents has two action forms (categories and requirements): scope to the requirement one.
const FORM = '[data-action-form]:has(select[name="scope"])';
const ymd = (days: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date(Date.now() + days * 86400_000));
const mondayOf = (d: string) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
};

async function addRequirement(page: Page, o: { name: string; docType: string; role: string; mode: "warn" | "block" }) {
  await go(page, "/settings/documents");
  await setValue(page, `${FORM} input[name="name"]`, o.name);
  const qual = await page.$$eval(`${FORM} select[name="categoryId"] option`, (os) => (os.find((x) => x.textContent === "Qualifications") as HTMLOptionElement).value);
  await page.select(`${FORM} select[name="categoryId"]`, qual);
  await setValue(page, `${FORM} input[name="docType"]`, o.docType);
  await page.select(`${FORM} select[name="scope"]`, "role");
  await setValue(page, `${FORM} input[name="role"]`, o.role);
  await page.select(`${FORM} select[name="mode"]`, o.mode);
  return submitAndRead(page, FORM);
}

async function setMode(page: Page, name: string) {
  await go(page, "/settings/documents");
  await Promise.all([
    page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).catch(() => null),
    page.evaluate((n) => {
      const li = [...document.querySelectorAll("li")].find((x) => x.textContent?.includes(n))!;
      (li.querySelector("button[title^='Switch']") as HTMLButtonElement).click();
    }, name),
  ]);
  await new Promise((r) => setTimeout(r, 1500));
}

/** Fill the shift drawer for Sarah and submit. Returns the page text afterwards (error in the drawer, or notice on the roster). */
async function addShift(page: Page, o: { day: string; role: string; start: string; end: string }) {
  await go(page, `/roster?week=${mondayOf(o.day)}&shift=new&day=${o.day}`);
  const sarah = await page.$$eval('[role="dialog"] select[name="employeeId"] option', (os) => (os.find((x) => x.textContent?.includes("Sarah")) as HTMLOptionElement).value);
  await page.select('[role="dialog"] select[name="employeeId"]', sarah);
  await page.$eval('[role="dialog"] input[name="start"]', (el, v) => ((el as HTMLInputElement).value = v), o.start); // type="time" inputs ignore typed text
  await page.$eval('[role="dialog"] input[name="end"]', (el, v) => ((el as HTMLInputElement).value = v), o.end); // type="time" inputs ignore typed text
  await setValue(page, '[role="dialog"] input[name="role"]', o.role);
  await page.click('[role="dialog"] button[type="submit"]');
  // Wait for the outcome: the drawer shows an error, or the save redirects away from ?shift=new.
  await page.waitForFunction(() => !location.search.includes("shift=new") || document.querySelector('[role="dialog"] [role="alert"]'), { timeout: 120_000 });
  await new Promise((r) => setTimeout(r, 3000));
  return text(page);
}

/** Remove this run's test rows straight from the database (only rows carrying this run's unique prefix). */
async function cleanup(stamp: number) {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.bypass_rls', 'on', true)");
    const sh = await c.query("delete from shifts where role like $1", [`E2EDuty${stamp}%`]);
    const rq = await c.query("delete from document_requirements where name like $1", [`E2E % ${stamp}`]);
    await c.query("commit");
    return { shifts: sh.rowCount ?? 0, requirements: rq.rowCount ?? 0 };
  } finally {
    await c.end();
  }
}

async function main() {
  const stamp = Date.now();
  const role = `E2EDuty${stamp}`;
  const r1 = `E2E First aid ${stamp}`; // Sarah's seeded First aid certificate expires 20 days from the seed date.
  const r2 = `E2E Missing doc ${stamp}`;
  const today = ymd(0);
  const later = ymd(40); // after her certificate expires (the seed sets that 20 days from today)
  const expires = new Date(`${ymd(20)}T12:00:00Z`).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");
  try {
    expect((await addRequirement(asad, { name: r1, docType: "First aid certificate", role, mode: "block" })).includes("now required"), "Requirement added (blocks)");
    expect((await addRequirement(asad, { name: r2, docType: `E2E nonexistent ${stamp}`, role, mode: "warn" })).includes("now required"), "Second requirement added (warns)");
    await shot(asad, "settings");

    // A held, valid document passes; a missing one only warns.
    let t = await addShift(asad, { day: today, role, start: "03:00", end: "04:00" });
    expect(t.includes("Shift saved, but this person is missing or has an expired document"), "Missing document with a warn requirement saves with a warning");
    const chip = await asad.$eval('main a[href*="shift="] [aria-label^="Document issue"]', (el) => el.getAttribute("aria-label") ?? "");
    expect(chip.includes(r2) && !chip.includes(r1), "Shift shows only the missing document (the held first aid is fine)");
    await shot(asad, "warned");

    // An expired document blocks, judged on the shift's day.
    t = await addShift(asad, { day: later, role, start: "03:00", end: "04:00" });
    expect(t.includes("Missing required documents for this duty") && t.includes(`${r1} expired on ${expires}`), "Expired document on the shift's day blocks the shift");

    // Switching to warn lets the same shift through, flagged.
    await setMode(asad, r1);
    t = await addShift(asad, { day: later, role, start: "03:00", end: "04:00" });
    expect(t.includes("Shift saved, but this person is missing or has an expired document"), "Switched to warn: the shift saves with a warning");
    expect((await text(asad)).includes("Document issues"), "Roster summary shows Document issues");

    // Back to block: publishing re-checks and refuses.
    await setMode(asad, r1);
    await go(asad, `/roster?week=${mondayOf(later)}&publish=1`);
    await asad.waitForSelector('[role="dialog"]', { timeout: 120_000 });
    // The dialog's button has no type attribute, so find it by its label.
    await asad.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) => b.textContent?.trim() === "Publish changes")!.click());
    await asad.waitForFunction(() => /Not published|Roster published/.test(document.body.innerText), { timeout: 120_000 });
    t = await text(asad);
    expect(/Not published: \d+ shifts? (has|have) a required document/.test(t), "Publishing is refused while a blocking requirement is unmet");
    await shot(asad, "publish-blocked");

    // Only the affected duty is checked.
    t = await addShift(asad, { day: today, role: `${role}-other`, start: "05:00", end: "06:00" });
    expect(!t.includes("Shift saved, but this person is missing") && !t.includes("Missing required documents"), "A shift for a different role is not affected");
  } finally {
    const gone = await cleanup(stamp).catch((e) => ({ error: String(e) }));
    console.log("cleanup:", JSON.stringify(gone));
    expect(!("error" in gone), "Cleanup: test shifts and requirements removed");
    await browser.close();
  }
  console.log("roster-docs: OK");
}

run(main);
