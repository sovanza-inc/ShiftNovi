// End-to-end check of Mileage: staff trips with odometer readings and photos, duplicate and validation errors, manager
// approve / ask for changes, withdrawing and resubmitting, review alerts, the Payroll tab summary, photo access and the
// rate and evidence settings. Removes its own rows and restores the settings afterwards; no reseed.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "dotenv";
import { Client } from "pg";
import type { Page } from "puppeteer-core";
import { expect, go, launch, OUT, run, screenshots, session, submitAndRead, text } from "./helpers";

config({ path: ".env.local", quiet: true });
const shot = screenshots("mil");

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

async function personUrl(page: Page, name: string) {
  await go(page, `/people?q=${encodeURIComponent(name.split(" ")[0])}`);
  const href = await page.evaluate((n) => [...document.querySelectorAll<HTMLAnchorElement>("main a[href^='/people/']")].find((a) => a.textContent?.includes(n))?.getAttribute("href"), name);
  if (!href) throw new Error(`No person ${name}`);
  return href.replace(/\/personal$/, "");
}

// Plain strings evaluated in the page (compiled functions reference helpers that don't exist there).
const FORM = '[data-action-form]:has(input[name="fromPlace"])';
const SETTINGS = '[data-action-form]:has(input[name="ratePerKm"])';
const setVal = (form: string, name: string, v: string) =>
  `(() => { const el = document.querySelector('${form} [name="${name}"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event("input", { bubbles: true })); })()`;

type Trip = { to: string; purpose: string; km?: string; odoStart?: string; odoEnd?: string };
async function trip(page: Page, t: Trip, photo?: string) {
  await page.evaluate(setVal(FORM, "fromPlace", "Head Office"));
  await page.evaluate(setVal(FORM, "toPlace", t.to));
  await page.evaluate(setVal(FORM, "purpose", t.purpose));
  await page.evaluate(setVal(FORM, "km", t.km ?? ""));
  await page.evaluate(setVal(FORM, "odoStart", t.odoStart ?? ""));
  await page.evaluate(setVal(FORM, "odoEnd", t.odoEnd ?? ""));
  if (photo) await (await page.$(`${FORM} input[type="file"]`))!.uploadFile(photo);
  return submitAndRead(page, FORM);
}

const fetchStatus = (page: Page, path: string) => page.evaluate(async (u) => (await fetch(u)).status, path);
const clickIn = (scope: string, label: string) => `[...document.querySelectorAll("${scope} button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)}).click()`;
const rowLink = (page: Page, needle: string) =>
  page.evaluate(
    (l) =>
      [...document.querySelectorAll<HTMLTableRowElement>("main tbody tr")]
        .find((r) => r.textContent?.includes(l))
        ?.querySelector("a")
        ?.getAttribute("href"),
    needle,
  );

async function main() {
  const started = new Date();
  const stamp = Date.now();
  const photo = join(OUT, `odometer-${stamp}.pdf`);
  writeFileSync(photo, "%PDF-1.4\n%%EOF\n");
  const a = { to: `E2E Site A ${stamp}`, purpose: `E2E trip ${stamp} A`, km: "42.5" };
  const b = { to: `E2E Site B ${stamp}`, purpose: `E2E trip ${stamp} B`, km: "50", odoStart: "1000", odoEnd: "1030" };
  const c = { to: `E2E Site C ${stamp}`, purpose: `E2E trip ${stamp} C`, odoStart: "2000", odoEnd: "2030" };
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");
  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");
  const before = await db(async (cl) => (await cl.query("select mileage_settings from tenants where name like 'Acme Cleaning%'")).rows[0]?.mileage_settings ?? null);

  try {
    // Staff: validation, submit, duplicate, odometer-only distance.
    await go(sarah, "/me/mileage");
    let t = await text(sarah);
    expect(t.includes("My mileage") && t.includes("New trip") && t.includes("Personal vehicle") && t.includes("Company vehicle"), "My mileage opens with the trip form");
    let msg = await submitAndRead(sarah, FORM);
    expect(msg.includes("Say where you started"), "An empty trip is refused");
    msg = await trip(sarah, a, photo);
    expect(msg.includes("42.5 km submitted"), "A trip with a photo is submitted");
    await go(sarah, "/me/mileage");
    msg = await trip(sarah, a);
    expect(msg.includes("already submitted"), "The same trip can't be submitted twice");
    await go(sarah, "/me/mileage");
    msg = await trip(sarah, b);
    expect(msg.includes("50 km submitted"), "A trip whose odometer disagrees is still accepted");
    await go(sarah, "/me/mileage");
    msg = await trip(sarah, c);
    expect(msg.includes("30 km submitted"), "Distance is worked out from the odometer when no kilometres are typed");
    await go(sarah, "/me/mileage");
    t = await text(sarah);
    expect(t.includes(a.to) && t.includes("Awaiting approval") && t.includes("$37.40"), "Trips are listed with the reimbursement (42.5 km at 88 cents)");
    await shot(sarah, "mine");

    // Manager: review alerts, photo access, ask for changes needs a reason.
    await go(asad, "/mileage?status=submitted");
    t = await text(asad);
    expect(t.includes(a.to) && t.includes("Sarah Nguyen"), "The manager sees the trips");
    const hrefB = (await rowLink(asad, b.to))!;
    await go(asad, hrefB);
    t = await text(asad);
    expect(t.includes("Worth a look") && t.includes("don't match the odometer"), "A mismatched odometer shows a warning to the reviewer");
    await shot(asad, "alert");
    await go(asad, "/mileage?status=submitted");
    const linkA = (await rowLink(asad, a.to))!;
    await go(asad, linkA);
    const tripId = linkA.split("/").pop()!;
    t = await text(asad);
    expect(t.includes("42.5 km") && t.includes("$37.40 at 88 cents per km"), "The trip page shows distance and the reimbursement");
    expect((await fetchStatus(asad, (await asad.evaluate(`document.querySelector('a[href^="/mileage-files/"]').getAttribute("href")`)) as string)) === 200, "The manager can open the odometer photo");
    expect((await fetchStatus(sarah, `/mileage-files/${tripId}/00000000-0000-0000-0000-000000000000`)) !== 200, "A made-up photo link isn't served");
    const nav = () => asad.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).catch(() => null);
    await Promise.all([nav(), asad.evaluate(clickIn("main", "Ask for changes"))]);
    t = await text(asad);
    expect(t.includes("Add a short reason"), "Asking for changes without a reason is refused");
    await asad.type('textarea[name="note"]', "Please add the odometer photo");
    await Promise.all([nav(), asad.evaluate(clickIn("main", "Ask for changes"))]);
    t = await text(asad);
    expect(t.includes("Changes requested"), "A manager can ask for changes");

    // Staff: sees the request, withdraws, resubmits; manager approves.
    await go(sarah, "/me/mileage");
    t = await text(sarah);
    expect(t.includes("Changes requested: Please add the odometer photo"), "Staff see what to fix");
    await sarah.evaluate(
      `(() => { const li = [...document.querySelectorAll("main li")].find((x) => x.textContent.includes("${a.to}")); [...li.querySelectorAll("button")].find((x) => x.textContent.trim() === "Withdraw").click(); })()`,
    );
    await sarah.waitForFunction((l) => [...document.querySelectorAll("main li")].some((x) => x.textContent?.includes(l) && x.textContent.includes("Withdrawn")), { timeout: 60_000 }, a.to);
    msg = await trip(sarah, a, photo);
    expect(msg.includes("42.5 km submitted"), "A withdrawn trip can be submitted again");
    await go(asad, "/mileage?status=submitted");
    await go(asad, (await rowLink(asad, a.to))!);
    await Promise.all([nav(), asad.evaluate(clickIn("main", "Approve"))]);
    t = await text(asad);
    expect(t.includes("Trip approved"), "A trip can be approved");
    await go(sarah, "/me/mileage");
    t = await text(sarah);
    expect(t.includes("Approved") && t.includes("Withdrawn"), "Staff see approved and withdrawn trips");

    // Payroll tab summary and the filtered list behind View Mileage.
    const base = await personUrl(asad, "Sarah Nguyen");
    await go(asad, `${base}/payroll`);
    t = await text(asad);
    expect(/1 approved trip/.test(t) && t.includes("42.5 km") && t.includes("$37.40") && t.includes("View Mileage"), "The Payroll tab summarises approved mileage");
    expect(!t.includes("Add Mileage"), "The Payroll tab has no Add Mileage button");
    const view = await asad.evaluate(`[...document.querySelectorAll("a")].find((x) => x.textContent.trim() === "View Mileage").getAttribute("href")`);
    await go(asad, view as string);
    t = await text(asad);
    expect(t.includes(a.to) && t.includes("Sarah Nguyen") && t.includes("Clear filters"), "View Mileage opens the list filtered to that person and period");

    // Settings: rate and photo rule take effect for new trips.
    await go(asad, "/settings/mileage");
    t = await text(asad);
    expect(t.includes("Rate for personal vehicles") && t.includes("Require an odometer photo"), "Mileage settings open");
    await asad.evaluate(setVal(SETTINGS, "ratePerKm", "100"));
    await asad.click(`${SETTINGS} input[name="photoRequired"]`);
    msg = await submitAndRead(asad, SETTINGS);
    expect(msg.includes("saved"), "Mileage settings can be saved");
    await go(sarah, "/me/mileage");
    msg = await trip(sarah, { to: `E2E Site D ${stamp}`, purpose: `E2E trip ${stamp} D`, km: "10" });
    expect(msg.includes("Attach a photo"), "A photo is required when the setting is on");
    await go(sarah, "/me/mileage");
    msg = await trip(sarah, { to: `E2E Site D ${stamp}`, purpose: `E2E trip ${stamp} D`, km: "10" }, photo);
    expect(msg.includes("10 km submitted"), "A trip with a photo is accepted under the new rule");
    await go(sarah, "/me/mileage");
    expect((await text(sarah)).includes("$10.00"), "The new rate applies to new trips (10 km at 100 cents)");
    expect((await text(sarah)).includes("$37.40"), "Earlier trips keep the rate they were submitted at");

    // Access: managers only for the module list.
    await go(sarah, "/mileage");
    expect(!(await text(sarah)).includes("Review and approve mileage trips."), "Staff can't open the manager Mileage list");
  } finally {
    await db(async (cl) => {
      const ids = (await cl.query("select id from mileage_trips where purpose like $1", [`E2E trip ${stamp}%`])).rows.map((r) => r.id);
      const fileIds = ids.length ? (await cl.query("select file_id from mileage_attachments where trip_id = any($1)", [ids])).rows.map((r) => r.file_id) : [];
      await cl.query("delete from mileage_trips where id = any($1)", [ids]);
      if (fileIds.length) await cl.query("delete from files where id = any($1)", [fileIds]);
      await cl.query("update tenants set mileage_settings = $1 where name like 'Acme Cleaning%'", [before === null ? null : JSON.stringify(before)]);
      await cl.query("delete from notifications where title like 'Mileage%' and created_at >= $1", [started]);
      await cl.query("delete from notifications where title like 'Changes needed on your mileage%' and created_at >= $1", [started]);
      await cl.query("delete from audit_log where (action like 'mileage.%' or action = 'settings.mileage') and created_at >= $1", [started]);
      console.log(`restore: ${ids.length} trips, ${fileIds.length} photos removed, settings reset`);
    });
    await browser.close();
  }
  console.log("mileage: OK");
}

run(main);
