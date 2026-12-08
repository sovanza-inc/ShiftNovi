// End-to-end check of required documents on the roster (lead spec D7). Additive: it creates two requirements scoped
// to a unique shift role plus a few shifts, and removes them again. It does not reseed.
import type { Page } from "puppeteer-core";
import { expect, go, launch, run, screenshots, session, setValue, submitAndRead, text } from "./helpers";

const shot = screenshots("rdoc");
const ymd = (days: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date(Date.now() + days * 86400_000));
const mondayOf = (d: string) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
};

async function addRequirement(page: Page, o: { name: string; docType: string; role: string; mode: "warn" | "block" }) {
  await go(page, "/settings/documents");
  await setValue(page, '[data-action-form] input[name="name"]', o.name);
  const qual = await page.$$eval('[data-action-form] select[name="categoryId"] option', (os) => (os.find((x) => x.textContent === "Qualifications") as HTMLOptionElement).value);
  await page.select('[data-action-form] select[name="categoryId"]', qual);
  await setValue(page, '[data-action-form] input[name="docType"]', o.docType);
  await page.select('[data-action-form] select[name="scope"]', "role");
  await setValue(page, '[data-action-form] input[name="role"]', o.role);
  await page.select('[data-action-form] select[name="mode"]', o.mode);
  return submitAndRead(page);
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
  await setValue(page, '[role="dialog"] input[name="start"]', o.start);
  await setValue(page, '[role="dialog"] input[name="end"]', o.end);
  await setValue(page, '[role="dialog"] input[name="role"]', o.role);
  await page.click('[role="dialog"] button[type="submit"]');
  await new Promise((r) => setTimeout(r, 4000));
  return text(page);
}

async function deleteMyShifts(page: Page, role: string, weeks: string[]) {
  for (const week of weeks) {
    await go(page, `/roster?week=${week}`);
    const hrefs = await page.$$eval('main a[href*="shift="]', (as) => [...new Set(as.map((a) => a.getAttribute("href")!))]);
    for (const h of hrefs) {
      await go(page, h);
      const r = await page.$eval('[role="dialog"] input[name="role"]', (i) => (i as HTMLInputElement).value).catch(() => "");
      if (r !== role) continue;
      await Promise.all([
        page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).catch(() => null),
        page.click('[role="dialog"] form button.text-danger, [role="dialog"] button::-p-text(Delete shift)'),
      ]);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

async function main() {
  const stamp = Date.now();
  const role = `E2EDuty${stamp}`;
  const r1 = `E2E First aid ${stamp}`; // Sarah's seeded First aid certificate expires 28 Dec 2026.
  const r2 = `E2E Missing doc ${stamp}`;
  const today = ymd(0);
  const later = "2027-01-05"; // after her certificate expires
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");
  const weeks = [mondayOf(today), mondayOf(later)];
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
    expect(t.includes("Missing required documents for this duty") && t.includes(`${r1} expired on 28 Dec 2026`), "Expired document on the shift's day blocks the shift");

    // Switching to warn lets the same shift through, flagged.
    await setMode(asad, r1);
    t = await addShift(asad, { day: later, role, start: "03:00", end: "04:00" });
    expect(t.includes("Shift saved, but this person is missing or has an expired document"), "Switched to warn: the shift saves with a warning");
    expect((await text(asad)).includes("Document issues"), "Roster summary shows Document issues");

    // Back to block: publishing re-checks and refuses.
    await setMode(asad, r1);
    await go(asad, `/roster?week=${mondayOf(later)}&publish=1`);
    await Promise.all([asad.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).catch(() => null), asad.click('[role="dialog"] button[type="submit"]')]);
    await new Promise((r) => setTimeout(r, 2500));
    t = await text(asad);
    expect(/Not published: \d+ shifts? (has|have) a required document/.test(t), "Publishing is refused while a blocking requirement is unmet");
    await shot(asad, "publish-blocked");

    // Only the affected duty is checked.
    t = await addShift(asad, { day: today, role: `${role}-other`, start: "05:00", end: "06:00" });
    expect(!t.includes("Shift saved, but this person is missing") && !t.includes("Missing required documents"), "A shift for a different role is not affected");
  } finally {
    await deleteMyShifts(asad, role, weeks).catch(() => null);
    await deleteMyShifts(asad, `${role}-other`, weeks).catch(() => null);
    await go(asad, "/settings/documents");
    for (const n of [r1, r2]) {
      await asad.evaluate((name) => {
        const li = [...document.querySelectorAll("li")].find((x) => x.textContent?.includes(name));
        (li?.querySelector("button[aria-label^='Remove']") as HTMLButtonElement | null)?.click();
      }, n);
      await new Promise((r) => setTimeout(r, 1500));
      await go(asad, "/settings/documents");
    }
    expect(!(await text(asad)).includes(`E2E First aid ${stamp}`), "Cleanup: requirements removed");
    await browser.close();
  }
  console.log("roster-docs: OK");
}

run(main);
