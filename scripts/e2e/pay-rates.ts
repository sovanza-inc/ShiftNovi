// End-to-end check of effective-dated pay rates: a future-dated rate is scheduled (not applied), it takes effect on its
// day, history is kept, and a past-dated change flags approved and exported pay for review. Changes Sarah Nguyen's
// rate, then restores everything straight in the database. No reseed.
import { config } from "dotenv";
import { Client } from "pg";
import type { Page } from "puppeteer-core";
import { expect, go, launch, run, session, settle, text } from "./helpers";

config({ path: ".env.local", quiet: true });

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
const ymd = (days: number) => new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10);
const setVal = (page: Page, name: string, v: string) =>
  page.evaluate(
    (n, val) => {
      const el = document.querySelector<HTMLInputElement>(`form[data-pay] [name="${n}"]`)!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    },
    name,
    v,
  );
async function saveRate(page: Page, url: string, rate: string, effective: string) {
  await go(page, url);
  await setVal(page, "hourlyRate", rate);
  await setVal(page, "effectiveDate", effective);
  await page.click('form[data-pay] button[type="submit"]');
  await Promise.race([page.waitForFunction(() => document.body.innerText.includes("Check the highlighted fields."), { timeout: 60_000 }), page.waitForNavigation({ waitUntil: "load", timeout: 60_000 })]).catch(() => null);
  await settle(page);
}

async function main() {
  const started = new Date();
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");
  const sarah = await db(async (c) => (await c.query(`select id, tenant_id, hourly_rate from employees where email like 'sarah.nguyen@%' limit 1`)).rows[0] as { id: string; tenant_id: string; hourly_rate: string });
  const url = `/people/${sarah.id}/pay`;
  const rate = () => db(async (c) => (await c.query(`select hourly_rate from employees where id = $1`, [sarah.id])).rows[0].hourly_rate as string);
  const original = Number(sarah.hourly_rate);
  const future = original + 10;

  try {
    // Invalid dates are refused.
    await saveRate(asad, url, String(future), ymd(1200));
    expect((await text(asad)).includes("more than two years away"), "An effective date years away is refused");
    expect(Number(await rate()) === original, "A refused change leaves the rate alone");

    // Future-dated: scheduled, not applied.
    await saveRate(asad, url, String(future), ymd(30));
    expect(Number(await rate()) === original, "A future-dated rate doesn't change today's rate");
    await go(asad, url);
    let t = await text(asad);
    expect(t.includes("Rate history") && t.includes("Scheduled") && t.includes(`$${future.toFixed(2)}/h`), "The scheduled rate is listed in the rate history");
    expect(t.includes("Current") && t.includes(`$${original.toFixed(2)}/h`), "The rate in force is kept in the history");

    // It takes effect on its day (the date arrives).
    await db(async (c) => c.query(`update pay_rate_changes set effective_from = $2 where employee_id = $1 and effective_from > current_date`, [sarah.id, ymd(-1)]));
    await go(asad, url);
    expect(Number(await rate()) === future, "A scheduled rate takes effect on its day");
    t = await text(asad);
    expect(t.includes("Before the first change") && t.includes("Past"), "The earlier rate stays in the history");

    // Retrospective: approved and exported pay in the window is flagged.
    const period = await db(async (c) => {
      const tn = (await c.query(`select to_char(pay_period_start,'YYYY-MM-DD') s, pay_period_days d from tenants where id = $1`, [sarah.tenant_id])).rows[0];
      const anchor = new Date(String(tn.s).slice(0, 10) + "T00:00:00Z").getTime();
      const dayMs = 86400_000;
      const today = new Date(ymd(0) + "T00:00:00Z").getTime();
      const start = new Date(anchor + Math.floor((today - anchor) / dayMs / tn.d) * tn.d * dayMs).toISOString().slice(0, 10);
      await c.query(`insert into timesheet_approvals (tenant_id, employee_id, period_start, hours) values ($1,$2,$3,10) on conflict do nothing`, [sarah.tenant_id, sarah.id, start]);
      await c.query(`insert into payroll_exports (tenant_id, period_start, period_label, includes_hours, people, totals, csv) values ($1,$2,'E2E period',true,1,'{}','x')`, [sarah.tenant_id, start]);
      return start;
    });
    await saveRate(asad, url, String(future + 5), period);
    const flags = await db(async (c) => (await c.query(`select kind from pay_adjustments where employee_id = $1 order by kind`, [sarah.id])).rows.map((r) => r.kind));
    expect(flags.join() === "approved_timesheet,exported", "A past-dated change flags the approved timesheet and the exported period");
    await go(asad, "/payroll");
    t = await text(asad);
    expect(t.includes("Pay changes needing review") && t.includes("already exported") && t.includes("timesheet already approved"), "Payroll lists the flagged pay changes");
    // Mark the first flag reviewed with a note.
    await asad.evaluate(() => {
      const f = [...document.querySelectorAll("main form")].find((x) => x.querySelector('input[name="note"]'))!;
      const i = f.querySelector<HTMLInputElement>('input[name="note"]')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, "Recalculated manually");
      i.dispatchEvent(new Event("input", { bubbles: true }));
      (f.querySelector("button") as HTMLElement).click();
    });
    await new Promise((r) => setTimeout(r, 2500));
    await go(asad, "/payroll");
    const left = await db(async (c) => (await c.query(`select count(*) n from pay_adjustments where employee_id = $1 and resolved_at is null`, [sarah.id])).rows[0].n);
    expect(left === "1", "Marking a flag reviewed (with a note) resolves just that one");
  } finally {
    await db(async (c) => {
      await c.query(`delete from pay_adjustments where employee_id = $1`, [sarah.id]);
      await c.query(`delete from pay_rate_changes where employee_id = $1`, [sarah.id]);
      await c.query(`delete from payroll_exports where period_label = 'E2E period'`);
      await c.query(`delete from timesheet_approvals where employee_id = $1 and approved_at > $2`, [sarah.id, started]);
      await c.query(`update employees set hourly_rate = $2 where id = $1`, [sarah.id, original.toFixed(2)]);
      await c.query(`delete from audit_log where created_at > $1 and (entity_id = $2 or action = 'payroll.adjustment_resolved')`, [started, sarah.id]);
      await c.query(`delete from notifications where created_at > $1 and title like 'A pay rate change%'`, [started]);
    });
    await browser.close();
  }
  console.log("pay-rates: OK");
}
run(main);
