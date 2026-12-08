// End-to-end check of People -> Pay Conditions: sections, validation, saving, allowances, compliance panel and history.
// Changes Sarah Nguyen's pay conditions, then restores them straight in the database. It does not reseed.
import { config } from "dotenv";
import { Client } from "pg";
import type { Page } from "puppeteer-core";
import { expect, go, launch, run, screenshots, session, text } from "./helpers";

config({ path: ".env.local", quiet: true });
const shot = screenshots("payc");

async function personUrl(page: Page, name: string) {
  await go(page, `/people?q=${encodeURIComponent(name.split(" ")[0])}`);
  const href = await page.evaluate((n) => [...document.querySelectorAll<HTMLAnchorElement>("main a[href^='/people/']")].find((a) => a.textContent?.includes(n))?.getAttribute("href"), name);
  if (!href) throw new Error(`No person ${name}`);
  return href.replace(/\/personal$/, "");
}

async function db<T>(fn: (c: Client) => Promise<T>) {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.bypass_rls', 'on', true)");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } finally {
    await c.end();
  }
}

// Plain strings evaluated in the page (compiled functions reference helpers that don't exist there).
const setVal = (name: string, v: string) =>
  `(() => { const el = document.querySelector('form[data-pay] [name="${name}"]'); const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); })()`;
const CLICK_ADD = `[...document.querySelectorAll('form[data-pay] button')].find((b) => /Add allowance/.test(b.textContent || '')).click()`;
const CLICK_ALL = (label: string) => `[...document.querySelectorAll('form[data-pay] button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)}).click()`;
const OPEN_COUNT = `[...document.querySelectorAll('form[data-pay] details')].filter((d) => d.open).length`;

async function main() {
  const started = new Date();
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");
  const base = await personUrl(asad, "Sarah Nguyen");
  const id = base.split("/").pop()!;
  const original = await db(async (c) => (await c.query("select hourly_rate, pay_conditions from employees where id = $1", [id])).rows[0]);

  try {
    await go(asad, `${base}/pay`);
    let t = await text(asad);
    for (const s of ["1. Award and classification", "2. Pay rate", "3. Ordinary hours", "4. Allowances", "5. Pay details", "Compliance and validation", "Advanced rules"])
      expect(t.includes(s), `Section "${s}" is shown`);
    expect(t.includes("Expand all") && t.includes("Collapse all"), "Expand all and Collapse all are offered");
    await asad.evaluate(CLICK_ALL("Collapse all"));
    expect((await asad.evaluate(OPEN_COUNT)) === 0, "Collapse all closes every section");
    await asad.evaluate(CLICK_ALL("Expand all"));
    expect((await asad.evaluate(OPEN_COUNT)) === 5, "Expand all opens every section");

    // Validation: a casual loading over 100% and an incomplete allowance are refused.
    await asad.evaluate(setVal("casualLoading", "150"));
    await asad.evaluate(CLICK_ADD);
    await asad.evaluate(setVal("al.0.amount", "5"));
    await asad.click('form[data-pay] button[type="submit"]');
    await asad.waitForFunction(() => document.body.innerText.includes("Check the highlighted fields."), { timeout: 60_000 });
    t = await text(asad);
    expect(t.includes("Enter a percentage from 0 to 100.") && t.includes("Name the allowance."), "Out-of-range loading and a nameless allowance are refused");

    // A valid save.
    await asad.evaluate(setVal("casualLoading", "25"));
    await asad.evaluate(setVal("al.0.name", "Vehicle"));
    await asad.evaluate(setVal("al.0.amount", "0.95"));
    await asad.evaluate(setVal("al.0.frequency", "km"));
    await asad.evaluate(setVal("instrument", "award"));
    await asad.evaluate(setVal("awardName", "Cleaning Services Award 2020 (MA000022)"));
    await asad.evaluate(setVal("classification", "Level 2"));
    await asad.evaluate(setVal("awardEffective", "2026-07-01"));
    await asad.evaluate(setVal("hoursPattern", "fixed"));
    await asad.evaluate(setVal("weeklyHours", "38"));
    await asad.evaluate(setVal("daysPerWeek", "5"));
    await asad.evaluate(setVal("costCentre", "CC-100"));
    await asad.click('form[data-pay] button[type="submit"]');
    await asad.waitForFunction(() => !location.pathname.endsWith("/pay"), { timeout: 60_000 });
    expect(true, "Saving moves on to the next tab");

    await go(asad, `${base}/pay`);
    t = await text(asad);
    const saved = await asad.evaluate(
      `({ a: document.querySelector('[name="awardName"]').value, c: document.querySelector('[name="casualLoading"]').value, n: document.querySelector('[name="al.0.name"]')?.value, f: document.querySelector('[name="al.0.frequency"]')?.value, cc: document.querySelector('[name="costCentre"]').value })`,
    );
    const s = saved as { a: string; c: string; n: string; f: string; cc: string };
    expect(s.a.includes("MA000022") && s.c === "25" && s.n === "Vehicle" && s.f === "km" && s.cc === "CC-100", "Saved values load back into the form");
    expect(t.includes("Pending Review") || t.includes("Warning"), "Compliance panel shows a status");
    expect(t.includes("not a compliance guarantee") || t.includes("not a guarantee of compliance"), "Compliance panel says it isn't a guarantee");
    expect(t.includes("Award or agreement type") && t.includes("Casual loading %") && t.includes("Allowances"), "History lists the changes");
    await shot(asad, "tab");

    // Removing the allowance saves cleanly.
    await asad.evaluate(`document.querySelector('form[data-pay] button[aria-label="Remove allowance 1"]').click()`);
    await asad.click('form[data-pay] button[type="submit"]');
    await asad.waitForFunction(() => !location.pathname.endsWith("/pay"), { timeout: 60_000 });
    await go(asad, `${base}/pay`);
    expect((await asad.evaluate(`document.querySelector('[name="al.0.name"]') === null`)) as boolean, "A removed allowance stays removed");

    // Managers can see but not edit.
    const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");
    await go(sarah, "/me");
    await go(sarah, `${base}/pay`);
    t = await text(sarah);
    expect(!t.includes("2. Pay rate"), "Staff can't open someone's Pay Conditions");
  } finally {
    await db(async (c) => {
      await c.query("update employees set hourly_rate = $2, pay_conditions = $3 where id = $1", [id, original.hourly_rate, original.pay_conditions]);
      const r = await c.query("delete from audit_log where entity = 'person' and entity_id = $1 and action = 'person.pay' and created_at >= $2", [id, started]);
      console.log(`restore: pay conditions reset, ${r.rowCount ?? 0} history rows removed`);
    });
    await browser.close();
  }
  console.log("pay-conditions: OK");
}

run(main);
