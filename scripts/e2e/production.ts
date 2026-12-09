// End-to-end check of Production: an admin sets up activities and rates, staff record work with evidence, duplicates
// and validation, manager approve/reject, rate changes only affecting new records, the Payroll tab summary and access.
// Removes its own rows afterwards; no reseed.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "dotenv";
import { Client } from "pg";
import type { Page } from "puppeteer-core";
import { expect, go, launch, OUT, run, screenshots, session, settle, submitAndRead, text } from "./helpers";

config({ path: ".env.local", quiet: true });
const shot = screenshots("prd");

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

const nav = (page: Page) =>
  page
    .waitForNavigation({ waitUntil: "load", timeout: 60_000 })
    .then(() => settle(page))
    .catch(() => null);
const NEW = '[data-action-form]:has(select[name="activityId"])';
const ADD = '[data-action-form]:has(input[name="unit"])';
const setVal = (form: string, name: string, v: string) =>
  `(() => { const el = document.querySelector('${form} [name="${name}"]'); const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event("input", { bubbles: true })); })()`;
const pick = (label: string) =>
  `(() => { const s = document.querySelector('${NEW} select[name="activityId"]'); const o = [...s.options].find((x) => x.textContent.trim().startsWith(${JSON.stringify(label)})); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(s, o.value); s.dispatchEvent(new Event("change", { bubbles: true })); })()`;
const click = (label: string) => `[...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)}).click()`;
const press = (page: Page, label: string) => Promise.all([nav(page), page.evaluate(click(label))]);
const fetchStatus = (page: Page, path: string) => page.evaluate(async (u) => (await fetch(u)).status, path);
const rowLink = (page: Page, needle: string) =>
  page.evaluate(
    (l) =>
      [...document.querySelectorAll<HTMLTableRowElement>("main tbody tr")]
        .find((r) => r.textContent?.includes(l))
        ?.querySelector("a")
        ?.getAttribute("href"),
    needle,
  );

async function record(page: Page, activity: string, fields: { quantity: string; jobRef?: string }, file?: string) {
  await page.evaluate(pick(activity));
  await page.evaluate(setVal(NEW, "quantity", fields.quantity));
  await page.evaluate(setVal(NEW, "jobRef", fields.jobRef ?? ""));
  if (file) await (await page.$(`${NEW} input[type="file"]`))!.uploadFile(file);
  return submitAndRead(page, NEW);
}

async function main() {
  const started = new Date();
  const stamp = Date.now();
  const file = join(OUT, `evidence-${stamp}.pdf`);
  writeFileSync(file, "%PDF-1.4\n%%EOF\n");
  const rooms = `E2E Rooms ${stamp}`;
  const jobs = `E2E Jobs ${stamp}`;
  const ref = `E2E-${stamp}`;
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");
  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");

  try {
    // Admin: activities and rates.
    await go(asad, "/settings/production");
    let t = await text(asad);
    expect(t.includes("Activities") && t.includes("Add activity"), "Production settings open");
    await asad.evaluate(setVal(ADD, "name", rooms));
    await asad.evaluate(setVal(ADD, "unit", "e2erooms"));
    await asad.evaluate(setVal(ADD, "rate", "2.50"));
    let msg = await submitAndRead(asad, ADD);
    expect(msg.includes("added"), "An activity with a rate can be added");
    await go(asad, "/settings/production");
    await asad.evaluate(setVal(ADD, "name", jobs));
    await asad.evaluate(setVal(ADD, "unit", "e2ejobs"));
    await asad.evaluate(setVal(ADD, "rate", ""));
    msg = await submitAndRead(asad, ADD);
    expect(msg.includes("added"), "An activity without a rate can be added");
    await go(asad, "/settings/production");
    await asad.evaluate(setVal(ADD, "name", rooms));
    await asad.evaluate(setVal(ADD, "unit", "x"));
    msg = await submitAndRead(asad, ADD);
    expect(msg.includes("already exists"), "A duplicate activity name is refused");

    // Staff: validation, submit, duplicate.
    await go(sarah, "/me/production");
    t = await text(sarah);
    expect(t.includes("My production") && t.includes("Record work") && t.includes(rooms), "My production lists the activities");
    msg = await submitAndRead(sarah, NEW);
    expect(msg.includes("Choose the production activity"), "An empty record is refused");
    msg = await record(sarah, rooms, { quantity: "10", jobRef: ref }, file);
    expect(msg.includes("10 e2erooms submitted"), "A record with evidence is submitted");
    await go(sarah, "/me/production");
    msg = await record(sarah, rooms, { quantity: "10", jobRef: ref });
    expect(msg.includes("already submitted"), "The same record can't be submitted twice");
    await go(sarah, "/me/production");
    msg = await record(sarah, jobs, { quantity: "3" });
    expect(msg.includes("3 e2ejobs submitted"), "Work on an activity with no rate can be recorded");
    await go(sarah, "/me/production");
    t = await text(sarah);
    expect(t.includes("$25.00") && t.includes("Awaiting approval"), "Earnings are worked out at the activity's rate (10 at $2.50)");
    await shot(sarah, "mine");

    // Manager: reject needs a reason, evidence access, then reject, resubmit, approve.
    await go(asad, "/production?status=submitted");
    t = await text(asad);
    expect(t.includes(rooms) && t.includes("Sarah Nguyen") && t.includes("No rate"), "The manager sees the records");
    const link = (await rowLink(asad, rooms))!;
    const recordId = link.split("/").pop()!;
    await go(asad, link);
    t = await text(asad);
    expect(t.includes("$25.00 at $2.5 per unit") && t.includes(ref), "The record page shows quantity, reference and earnings");
    expect((await fetchStatus(asad, (await asad.evaluate(`document.querySelector('a[href^="/production-files/"]').getAttribute("href")`)) as string)) === 200, "The manager can open the evidence");
    expect((await fetchStatus(sarah, `/production-files/${recordId}/00000000-0000-0000-0000-000000000000`)) !== 200, "A made-up evidence link isn't served");
    await press(asad, "Reject");
    expect((await text(asad)).includes("Add a short reason"), "Rejecting without a reason is refused");
    await asad.type('textarea[name="note"]', "Wrong job reference");
    await press(asad, "Reject");
    expect((await text(asad)).includes("Record rejected"), "A record can be rejected with a reason");
    await go(sarah, "/me/production");
    expect((await text(sarah)).includes("Rejected: Wrong job reference"), "Staff see why it was rejected");
    msg = await record(sarah, rooms, { quantity: "10", jobRef: ref }, file);
    expect(msg.includes("submitted"), "A rejected record can be submitted again");
    await go(asad, "/production?status=submitted");
    await go(asad, (await rowLink(asad, rooms))!);
    await press(asad, "Approve");
    expect((await text(asad)).includes("Record approved"), "A record can be approved");

    // Withdraw the no-rate record.
    await go(sarah, "/me/production");
    await sarah.evaluate(
      `(() => { const li = [...document.querySelectorAll("main li")].find((x) => x.textContent.includes("3 e2ejobs")); [...li.querySelectorAll("button")].find((b) => b.textContent.trim() === "Withdraw").click(); })()`,
    );
    await sarah.waitForFunction(() => [...document.querySelectorAll("main li")].some((x) => x.textContent?.includes("3 e2ejobs") && x.textContent.includes("Withdrawn")), { timeout: 60_000 });
    expect(true, "A record can be withdrawn");

    // Payroll tab summary.
    const base = await personUrl(asad, "Sarah Nguyen");
    await go(asad, `${base}/payroll`);
    t = await text(asad);
    expect(/1 approved record/.test(t) && t.includes("$25.00") && t.includes("10 e2erooms") && t.includes("View Production"), "The Payroll tab summarises approved production by unit");
    const view = await asad.evaluate(`[...document.querySelectorAll("a")].find((x) => x.textContent.trim() === "View Production").getAttribute("href")`);
    await go(asad, view as string);
    t = await text(asad);
    expect(t.includes(rooms) && t.includes("Sarah Nguyen") && t.includes("Clear filters"), "View Production opens the list filtered to that person and period");

    // A rate change only affects new records.
    await go(asad, "/settings/production");
    await asad.evaluate(
      `(() => { const li = [...document.querySelectorAll("main li")].find((x) => x.textContent.includes(${JSON.stringify(rooms)})); const el = li.querySelector('input[name="rate"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "3"); })()`,
    );
    await Promise.all([
      nav(asad),
      asad.evaluate(
        `(() => { const li = [...document.querySelectorAll("main li")].find((x) => x.textContent.includes(${JSON.stringify(rooms)})); [...li.querySelectorAll("button")].find((b) => b.textContent.trim() === "Save").click(); })()`,
      ),
    ]);
    await new Promise((r) => setTimeout(r, 1500));
    await go(sarah, "/me/production");
    msg = await record(sarah, rooms, { quantity: "2" });
    expect(msg.includes("2 e2erooms submitted"), "A record is accepted after the rate changes");
    await go(sarah, "/me/production");
    t = await text(sarah);
    expect(t.includes("$6.00") && t.includes("$25.00"), "The new rate applies to new records and old ones keep theirs");

    // Hiding an activity removes it from the form.
    await go(asad, "/settings/production");
    await Promise.all([
      nav(asad),
      asad.evaluate(
        `(() => { const li = [...document.querySelectorAll("main li")].find((x) => x.textContent.includes(${JSON.stringify(jobs)})); [...li.querySelectorAll("button")].find((b) => b.textContent.trim() === "Hide").click(); })()`,
      ),
    ]);
    await new Promise((r) => setTimeout(r, 1500));
    await go(sarah, "/me/production");
    const opts = await sarah.$$eval(`${NEW} select[name="activityId"] option`, (o) => o.map((x) => x.textContent?.trim() ?? ""));
    expect(opts.some((o) => o.startsWith(rooms)) && !opts.some((o) => o.startsWith(jobs)), "A hidden activity disappears from the staff form");

    // Access.
    await go(sarah, "/production");
    expect(!(await text(sarah)).includes("Review and approve production records."), "Staff can't open the manager Production list");
  } finally {
    await db(async (c) => {
      const ids = (await c.query("select r.id from production_records r join production_activities a on a.id = r.activity_id where a.name like 'E2E %'")).rows.map((r) => r.id);
      const fileIds = ids.length ? (await c.query("select file_id from production_attachments where record_id = any($1)", [ids])).rows.map((r) => r.file_id) : [];
      await c.query("delete from production_records where id = any($1)", [ids]);
      if (fileIds.length) await c.query("delete from files where id = any($1)", [fileIds]);
      await c.query("delete from production_activities where name like 'E2E %'");
      await c.query("delete from notifications where title like 'Production %' and created_at >= $1", [started]);
      await c.query("delete from audit_log where (action like 'production.%' or action = 'settings.production_activity') and created_at >= $1", [started]);
      console.log(`restore: ${ids.length} records, ${fileIds.length} files removed`);
    });
    await browser.close();
  }
  console.log("production: OK");
}

run(main);
