// End-to-end check of event-triggered forms (created from the roster) and two-step approval. Seeds a template,
// an "after each shift" assignment and shifts, then removes everything it created. No reseed.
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
const nav = (page: Page) => page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).then(() => settle(page)).catch(() => null);
const press = (page: Page, label: string) => Promise.all([nav(page), page.evaluate((l) => ([...document.querySelectorAll("main button")].find((b) => b.textContent?.trim().startsWith(l)) as HTMLElement).click(), label)]);
const buttons = (page: Page) => page.evaluate(() => [...document.querySelectorAll("main button")].map((b) => b.textContent?.trim() ?? ""));

async function main() {
  const stamp = Date.now();
  const name = `E2E After-shift check ${stamp}`;
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");
  const priya = await session(browser, "priya@acmecleaning.com.au");
  const ctx = await db(async (c) => {
    const e = (await c.query(`select tenant_id from employees limit 1`)).rows[0];
    const s = (await c.query(`select id from sites where tenant_id = $1 limit 1`, [e.tenant_id])).rows[0];
    // A throwaway person, so the seeded roster doesn't add forms of its own.
    const p = (await c.query(`insert into employees (tenant_id, code, first_name, last_name) values ($1,$2,$3,'Tester') returning id`, [e.tenant_id, `E${String(stamp).slice(-8)}`, `E2EForm${String(stamp).slice(-6)}`])).rows[0];
    return { emp: p.id as string, tenant: e.tenant_id as string, site: s.id as string };
  });
  let templateId = "";

  try {
    await db(async (c) => {
      templateId = (
        await c.query(
          `insert into form_templates (tenant_id, name, category, fields, requires_approval, approval_levels, status) values ($1,$2,'Safety',$3,true,2,'active') returning id`,
          [ctx.tenant, name, JSON.stringify([{ id: "f1", type: "text", label: "Notes", required: false }])],
        )
      ).rows[0].id;
      await c.query(
        `insert into form_assignments (tenant_id, template_id, target, recurrence, start_date, due_days, trigger) values ($1,$2,$3,'once',current_date - 60,3,'shift_end')`,
        [ctx.tenant, templateId, JSON.stringify({ kind: "people", values: [ctx.emp] })],
      );
      // A finished shift (yesterday) and an upcoming one (tomorrow), both published.
      await c.query(`insert into shifts (tenant_id, employee_id, site_id, starts_at, ends_at, status) values ($1,$2,$3, now() - interval '1 day 8 hours', now() - interval '1 day', 'published')`, [ctx.tenant, ctx.emp, ctx.site]);
      await c.query(`insert into shifts (tenant_id, employee_id, site_id, starts_at, ends_at, status) values ($1,$2,$3, now() + interval '1 day', now() + interval '1 day 8 hours', 'published')`, [ctx.tenant, ctx.emp, ctx.site]);
    });

    // Opening Forms creates what the roster calls for: one form, for the finished shift only.
    await go(asad, "/forms");
    const made = await db(async (c) => (await c.query(`select id, due_date, occurrence from form_requests where template_id = $1`, [templateId])).rows);
    expect(made.length === 1, "A finished shift creates one form; an upcoming shift doesn't");
    await go(asad, "/forms");
    expect((await db(async (c) => (await c.query(`select count(*) from form_requests where template_id = $1`, [templateId])).rows[0].count)) === "1", "Opening Forms again doesn't create it twice");
    const reqId = made[0].id as string;

    // Assignments list names the trigger.
    await go(asad, "/forms?view=assignments");
    expect((await text(asad)).includes("After each shift"), "The assignment shows when it is created");

    // Staff submits (simulated), then two-step approval: manager, then a different admin.
    await db(async (c) => c.query(`update form_requests set status='submitted', review='pending', submitted_at=now(), answers='{"f1":"ok"}', fields_snapshot=$2 where id=$1`, [reqId, JSON.stringify([{ id: "f1", type: "text", label: "Notes", required: false }])]));
    await go(priya, `/forms/submissions/${reqId}`);
    let t = await text(priya);
    expect(t.includes("two approvals") && t.includes("approval 1 of 2"), "The review shows it needs two approvals");
    await press(priya, "Approve");
    await go(priya, `/forms/submissions/${reqId}`);
    t = await text(priya);
    expect(t.includes("approval 2 of 2") && !(await buttons(priya)).some((b) => b.startsWith("Approve")), "After the first approval it waits for an admin; a manager can't give the second");
    await go(asad, `/forms/submissions/${reqId}`);
    expect((await buttons(asad)).some((b) => b.startsWith("Approve")), "An admin can give the second approval");
    await press(asad, "Approve");
    const final = await db(async (c) => (await c.query(`select review, review_step, jsonb_array_length(approvals) n from form_requests where id = $1`, [reqId])).rows[0]);
    expect(final.review === "approved" && final.n === 2, "Two approvals finish the review and are both recorded");

    // The same admin can't give both approvals.
    await db(async (c) => c.query(`update form_requests set review='pending', review_step=2, approvals=$2 where id=$1`, [reqId, JSON.stringify([{ step: 1, userId: (await c.query(`select id from users where email='asad@acmecleaning.com.au'`)).rows[0].id, at: new Date().toISOString() }])]));
    await go(asad, `/forms/submissions/${reqId}`);
    t = await text(asad);
    expect(!(await buttons(asad)).some((b) => b.startsWith("Approve")) && t.includes("different workspace admin"), "The same admin can't give both approvals");
  } finally {
    await db(async (c) => {
      if (templateId) await c.query(`delete from form_templates where id = $1`, [templateId]);
      await c.query(`delete from shifts where employee_id = $1`, [ctx.emp]);
      await c.query(`delete from employees where id = $1`, [ctx.emp]);
      await c.query(`delete from notifications where title like $1 or title like $2`, [`%${name}%`, `%after-shift%`]);
      await c.query(`delete from audit_log where created_at > now() - interval '30 minutes' and meta::text like $1`, [`%${name}%`]);
    });
    await browser.close();
  }
  console.log("forms-triggers: OK");
}
run(main);
