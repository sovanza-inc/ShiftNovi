// End-to-end check of the Payroll export page, the module reports and Visitors. Seeds one approved expense claim,
// exports it, checks it can't go out twice, then removes everything it created. No reseed.
import { config } from "dotenv";
import { Client } from "pg";
import type { Page } from "puppeteer-core";
import { expect, go, launch, run, screenshots, session, settle, submitAndRead, text } from "./helpers";

config({ path: ".env.local", quiet: true });
const shot = screenshots("pr");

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
const nav = (page: Page) => page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).then(() => settle(page)).catch(() => null);
const press = (page: Page, label: string) => Promise.all([nav(page), page.evaluate((l) => ([...document.querySelectorAll("main button")].find((b) => b.textContent?.trim().includes(l)) as HTMLElement).click(), label)]);
const setVal = (page: Page, name: string, v: string) =>
  page.evaluate(
    (n, val) => {
      const el = document.querySelector<HTMLInputElement>(`[data-action-form] [name="${n}"]`)!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    },
    name,
    v,
  );
// Staff are redirected away from admin pages, so a fetch ends on another URL (or a non-200).
const blocked = (page: Page, path: string) => page.evaluate(async (u) => { const r = await fetch(u); return r.status !== 200 || !r.url.includes(u.split("?")[0]); }, path);

// Staff are redirected away from admin pages; the admin content must not be in what they get back.
const hidden = (page: Page, path: string, needle: string) => page.evaluate(async (u, n) => !(await (await fetch(u)).text()).includes(n), path, needle);

async function main() {
  const started = new Date();
  const stamp = Date.now();
  const marker = `E2E payroll claim ${stamp}`;
  const visitor = `E2E Visitor ${stamp}`;
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");
  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");
  const tenantId = await db(async (c) => (await c.query(`select tenant_id from employees where email like 'sarah.nguyen@%' limit 1`)).rows[0].tenant_id as string);
  const who = `E2EPay${stamp}`;
  let empId = "";
  let cat: { id: string } | undefined;

  try {
    // A throwaway person with a payroll ID and one approved claim, and no hours, so only the claim goes out.
    // The page opens on the last finished pay period; date the claim inside it.
    await go(asad, "/payroll");
    const periodStart = await asad.evaluate(() => document.querySelector<HTMLSelectElement>('select[name="period"]')!.value);
    await db(async (c) => {
      empId = (await c.query(`insert into employees (tenant_id, code, first_name, last_name, payroll_external_id) values ($1,$2,$3,'Tester','E2E-PAY') returning id`, [tenantId, `E${String(stamp).slice(-8)}`, who])).rows[0].id;
      // A freshly seeded workspace has no categories until someone opens Expenses; use a throwaway one.
      cat = (await c.query(`insert into expense_categories (tenant_id, name) values ($1,$2) returning id`, [tenantId, `E2E cat ${stamp}`])).rows[0];
      await c.query(`insert into expense_claims (tenant_id, employee_id, category_id, amount_cents, spent_on, description, status) values ($1,$2,$3,2450,$5,$4,'approved')`, [tenantId, empId, cat!.id, marker, periodStart]);
    });

    // Payroll page.
    await go(asad, "/payroll");
    let t = await text(asad);
    expect(t.includes("Ready to export") && t.includes("Export history"), "The Payroll page opens");
    expect(t.includes(who) && t.includes("$24.50"), "The approved claim is in the export");
    await shot(asad, "page");
    await press(asad, "Export payroll data");
    t = await text(asad);
    expect(t.includes("Export created"), "An export can be created");
    const href = await asad.evaluate(() => document.querySelector<HTMLAnchorElement>('a[href^="/payroll/export/"]')?.getAttribute("href"));
    expect(!!href, "The export appears in the history");
    const csv = await asad.evaluate(async (u) => (await fetch(u!)).text(), href);
    expect(csv.includes(who) && csv.includes("24.50"), "The CSV holds the claim in dollars");
    expect((await blocked(sarah, href!)), "Staff can't download an export");
    await go(asad, "/payroll");
    t = await text(asad);
    expect(!t.includes(marker) && !(await asad.evaluate(() => document.querySelector("main tbody")?.textContent?.includes("$24.50"))), "The claim isn't offered a second time");

    // Void releases the export's items; a paid export is final.
    await press(asad, "Void");
    t = await text(asad);
    expect(t.includes("Voided"), "An unpaid export can be voided");
    await go(asad, "/payroll");
    t = await text(asad);
    expect(t.includes(who) && t.includes("$24.50"), "A voided export's claim is offered for export again");
    await press(asad, "Export payroll data");
    await press(asad, "Mark as paid");
    t = await text(asad);
    expect(t.includes("Paid"), "An export can be marked as paid");
    const btns = await asad.evaluate(() => [...document.querySelectorAll("main button")].map((b) => b.textContent?.trim()));
    expect(!btns.includes("Mark as paid") && !btns.includes("Void"), "A paid export can't be paid again or voided");
    await go(asad, "/payroll");
    expect(!(await text(asad)).includes(who) || !(await asad.evaluate(() => document.querySelector("main tbody")?.textContent?.includes("$24.50"))), "A paid export's claim isn't offered again");

    // Reports.
    await go(asad, "/reports");
    t = await text(asad);
    expect(t.includes("Expenses") && t.includes("Mileage") && t.includes("Production") && t.includes("Tasks"), "The four module reports are listed");
    await go(asad, `/reports/expenses?period=${periodStart}`);
    t = await text(asad);
    expect(t.includes(marker) && t.includes("Approved total"), "The Expenses report lists the claim with a total");
    for (const r of ["mileage", "production", "tasks"]) {
      await go(asad, `/reports/${r}`);
      const rt = await text(asad);
      expect(rt.toLowerCase().includes(r) && !rt.includes("could not be found"), `The ${r} report opens`);
    }
    const x = await asad.evaluate(async (p) => {
      const r = await fetch(`/reports/expenses/export?format=csv&period=${p}`);
      return { s: r.status, b: await r.text() };
    }, periodStart);
    expect(x.s === 200 && x.b.includes(marker), "The Expenses report exports to CSV");
    expect((await blocked(sarah, "/reports/expenses/export")), "Staff can't export reports");

    // Visitors.
    await go(asad, "/visitors");
    t = await text(asad);
    expect(t.includes("Register a visitor") && t.includes("On site now"), "Visitors opens");
    await setVal(asad, "name", "J");
    expect((await submitAndRead(asad)).includes("name"), "A visitor needs a name");
    await go(asad, "/visitors");
    await setVal(asad, "name", visitor);
    await setVal(asad, "purpose", "Fire safety inspection");
    expect((await submitAndRead(asad)).includes("is registered"), "A visitor can be registered");
    await go(asad, "/visitors");
    t = await text(asad);
    expect(t.includes(visitor) && t.includes("Expected"), "The visitor is listed as expected");
    await press(asad, "Check in");
    expect((await text(asad)).includes("On site"), "The visitor can be checked in");
    await shot(asad, "visitors");
    await go(asad, "/visitors");
    const badge = await asad.evaluate(() => document.querySelector<HTMLAnchorElement>('a[href$="/badge"]')?.getAttribute("href"));
    expect(!!badge, "A visitor on site has a Badge link");
    await go(asad, badge!);
    t = await text(asad);
    expect(t.includes("VISITOR") && t.includes(visitor) && t.includes("Print"), "The visitor badge shows their name and can be printed");
    await go(asad, "/visitors");
    await press(asad, "Check out");
    t = await text(asad);
    expect(t.includes("Left") && t.includes(visitor), "The visitor can be checked out");
    expect(await hidden(sarah, "/visitors", "Register a visitor"), "Staff can't open the visitor register");
    expect(await hidden(sarah, "/payroll", "Export payroll data"), "Staff can't open Payroll");
  } finally {
    await db(async (c) => {
      await c.query(`delete from expense_claims where description = $1`, [marker]);
      await c.query(`delete from expense_categories where name = $1`, [`E2E cat ${stamp}`]);
      await c.query(`delete from payroll_exports where tenant_id = $1 and csv like $2`, [tenantId, `%${who}%`]);
      if (empId) await c.query(`delete from employees where id = $1`, [empId]);
      await c.query(`delete from visitors where name = $1`, [visitor]);
      await c.query(`delete from notifications where title like $1`, [`%${visitor}%`]);
      await c.query(`delete from audit_log where action in ('payroll.export','visitor.expected','visitor.checked_in','visitor.checked_out') and created_at > $1`, [started]);
    });
    await browser.close();
  }
  console.log("payroll-run: OK");
}
run(main);
