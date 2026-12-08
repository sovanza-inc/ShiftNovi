// End-to-end check of Settings -> Public holidays: national fill-in, custom holidays, validation, site calendars and access.
// Adds holidays and changes site calendars, then removes/restores them straight in the database. It does not reseed.
import { config } from "dotenv";
import { Client } from "pg";
import { expect, go, launch, run, screenshots, session, submitAndRead, text } from "./helpers";

config({ path: ".env.local", quiet: true });
const shot = screenshots("hol");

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
const setVal = (form: string, name: string, v: string) =>
  `(() => { const el = document.querySelector('${form} [name="${name}"]'); const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); })()`;

async function main() {
  const started = new Date();
  const stamp = Date.now();
  const year = new Date().getFullYear();
  const name = `E2E Cup Day ${stamp}`;
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");
  const sitesBefore = await db(async (c) => (await c.query("select id, holiday_region from sites order by name")).rows as { id: string; holiday_region: string | null }[]);

  try {
    await go(asad, "/settings/holidays");
    let t = await text(asad);
    expect(t.includes("Public holidays") && t.includes("Site calendars") && t.includes(`Holidays in ${year}`), "Public holidays page opens with its sections");
    expect(t.includes("Entered by hand for now"), "It says holidays are entered by hand");
    expect((await asad.$('a[href="/settings/holidays"]')) !== null, "Public holidays is in the settings tabs");

    const fill = '[data-action-form]:has(select[name="year"])';
    let msg = await submitAndRead(asad, fill);
    expect(/Added \d+ national holiday|already listed/.test(msg), "Filling in national holidays reports what it did");
    await go(asad, "/settings/holidays");
    t = await text(asad);
    expect(t.includes("Christmas Day") && t.includes("Good Friday") && t.includes("Easter Monday") && t.includes("Anzac Day"), "National holidays are listed");
    msg = await submitAndRead(asad, fill);
    expect(msg.includes("already listed"), "Filling in again adds nothing twice");

    const add = '[data-action-form]:has(input[name="date"])';
    await asad.evaluate(setVal(add, "date", `${year}-11-03`));
    await asad.evaluate(setVal(add, "name", name));
    await asad.evaluate(setVal(add, "region", "VIC"));
    msg = await submitAndRead(asad, add);
    expect(msg.includes("added"), "A state holiday can be added");
    await go(asad, "/settings/holidays");
    t = await text(asad);
    expect(t.includes(name) && t.includes("VIC"), "It is listed with its state");
    await shot(asad, "list");

    await asad.evaluate(setVal(add, "date", `${year}-11-03`));
    await asad.evaluate(setVal(add, "name", name));
    await asad.evaluate(setVal(add, "region", "VIC"));
    msg = await submitAndRead(asad, add);
    expect(msg.includes("already listed"), "The same holiday can't be added twice");
    await asad.evaluate(setVal(add, "name", "X"));
    msg = await submitAndRead(asad, add);
    expect(msg.includes("2 to 80 characters"), "A too-short name is refused");

    // Site calendar.
    await go(asad, "/settings/holidays");
    await asad.evaluate(
      `(() => { const s = document.querySelector('select[aria-label^="Holiday calendar for"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(s, "VIC"); s.dispatchEvent(new Event("change", { bubbles: true })); s.closest("form").requestSubmit(); })()`,
    );
    await new Promise((r) => setTimeout(r, 2500));
    await go(asad, "/settings/holidays");
    expect((await asad.evaluate(`document.querySelector('select[aria-label^="Holiday calendar for"]').value`)) === "VIC", "A site's state calendar is saved");

    // Remove the custom holiday.
    await asad.evaluate(`document.querySelector('button[aria-label^="Remove ${name}"]').click()`);
    await new Promise((r) => setTimeout(r, 2500));
    await go(asad, "/settings/holidays");
    t = await text(asad);
    expect(!t.includes(name), "A holiday can be removed");

    const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");
    await go(sarah, "/settings/holidays");
    t = await text(sarah);
    expect(!t.includes("Site calendars"), "Staff can't open the holiday settings");
  } finally {
    await db(async (c) => {
      const del = await c.query("delete from public_holidays where created_at >= $1", [started]);
      for (const s of sitesBefore) await c.query("update sites set holiday_region = $2 where id = $1", [s.id, s.holiday_region]);
      await c.query("delete from audit_log where action in ('settings.holiday', 'settings.holiday_region') and created_at >= $1", [started]);
      console.log(`restore: ${del.rowCount ?? 0} holidays removed, ${sitesBefore.length} site calendars reset`);
    });
    await browser.close();
  }
  console.log("holidays: OK");
}

run(main);
