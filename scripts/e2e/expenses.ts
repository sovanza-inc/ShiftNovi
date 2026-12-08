// End-to-end check of Expenses: staff claims with receipts, duplicate and validation errors, manager approve/reject,
// withdrawing, the Payroll tab summary, receipt access and category settings. Removes its own rows afterwards; no reseed.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { config } from "dotenv";
import { Client } from "pg";
import type { Page } from "puppeteer-core";
import { expect, go, launch, OUT, run, screenshots, session, submitAndRead, text } from "./helpers";

config({ path: ".env.local", quiet: true });
const shot = screenshots("exp");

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
const FORM = '[data-action-form]:has(select[name="categoryId"])';
const setVal = (name: string, v: string) =>
  `(() => { const el = document.querySelector('${FORM} [name="${name}"]'); const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, "value").set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); })()`;
const PICK_CATEGORY = (label: string) =>
  `(() => { const s = document.querySelector('${FORM} select[name="categoryId"]'); const o = [...s.options].find((x) => x.textContent.trim() === ${JSON.stringify(label)}); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(s, o.value); s.dispatchEvent(new Event("change", { bubbles: true })); })()`;

async function claim(page: Page, fields: { amount: string; description: string }, pdf?: string) {
  await page.evaluate(PICK_CATEGORY("Meals"));
  await page.evaluate(setVal("amount", fields.amount));
  await page.evaluate(setVal("description", fields.description));
  if (pdf) await (await page.$(`${FORM} input[type="file"]`))!.uploadFile(pdf);
  return submitAndRead(page, FORM);
}

async function fetchStatus(page: Page, path: string) {
  return page.evaluate(async (u) => (await fetch(u)).status, path);
}

async function main() {
  const started = new Date();
  const stamp = Date.now();
  const pdf = join(OUT, `receipt-${stamp}.pdf`);
  writeFileSync(pdf, "%PDF-1.4\n%%EOF\n");
  const lunch = `E2E lunch ${stamp}`;
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");
  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");

  try {
    // Staff: validation, submit, duplicate.
    await go(sarah, "/me/expenses");
    let t = await text(sarah);
    expect(t.includes("My expenses") && t.includes("New claim") && t.includes("Meals") && t.includes("Accommodation"), "My expenses opens with the standard categories");
    let msg = await submitAndRead(sarah, FORM);
    expect(msg.includes("Choose a category"), "An empty claim is refused");
    msg = await claim(sarah, { amount: "24.50", description: lunch }, pdf);
    expect(msg.includes("$24.50 submitted"), "A claim with a receipt is submitted");
    await go(sarah, "/me/expenses");
    msg = await claim(sarah, { amount: "24.50", description: lunch });
    expect(msg.includes("already claimed"), "The same claim can't be submitted twice");
    await go(sarah, "/me/expenses");
    t = await text(sarah);
    expect(t.includes(lunch) && t.includes("Awaiting approval") && t.includes("$24.50"), "The claim is listed as awaiting approval");
    await shot(sarah, "mine");

    // Manager: reject needs a reason; then reject properly.
    await go(asad, "/expenses?status=submitted");
    t = await text(asad);
    expect(t.includes(lunch) && t.includes("Sarah Nguyen"), "The manager sees the claim");
    const href = await asad.evaluate(
      (l) =>
        [...document.querySelectorAll<HTMLTableRowElement>("main tbody tr")]
          .find((r) => r.textContent?.includes(l))
          ?.querySelector("a")
          ?.getAttribute("href"),
      lunch,
    );
    const claimUrl = href!;
    const claimId = claimUrl.split("/").pop()!;
    await go(asad, claimUrl);
    t = await text(asad);
    expect(t.includes("$24.50") && t.includes("receipt"), "The claim page shows the amount and a receipt link");
    expect((await fetchStatus(asad, (await asad.evaluate(`document.querySelector('a[href^="/expense-files/"]').getAttribute("href")`)) as string)) === 200, "The manager can open the receipt");
    const rejectBtn = async () => asad.evaluate(`[...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === "Reject").click()`);
    await Promise.all([asad.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).catch(() => null), rejectBtn()]);
    t = await text(asad);
    expect(t.includes("Add a short reason"), "Rejecting without a reason is refused");
    await asad.type('textarea[name="note"]', "Wrong date on the receipt");
    await Promise.all([asad.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).catch(() => null), rejectBtn()]);
    t = await text(asad);
    expect(t.includes("Claim rejected") && t.includes("Rejected"), "The claim can be rejected with a reason");
    await shot(asad, "rejected");

    await go(sarah, "/me/expenses");
    t = await text(sarah);
    expect(t.includes("Rejected: Wrong date on the receipt"), "Staff see why it was rejected");
    expect((await fetchStatus(sarah, `/expense-files/${claimId}/00000000-0000-0000-0000-000000000000`)) !== 200, "A made-up receipt link isn't served");

    // Re-submit after rejection (allowed), approve it; a second claim is withdrawn.
    msg = await claim(sarah, { amount: "24.50", description: lunch }, pdf);
    expect(msg.includes("submitted"), "A rejected claim can be submitted again");
    await go(sarah, "/me/expenses");
    msg = await claim(sarah, { amount: "12.00", description: `${lunch} B` });
    expect(msg.includes("$12.00 submitted"), "A second claim is submitted");
    await go(sarah, "/me/expenses");
    await sarah.evaluate(
      `(() => { const li = [...document.querySelectorAll("main li")].find((x) => x.textContent.includes("${lunch} B")); [...li.querySelectorAll("button")].find((b) => b.textContent.trim() === "Withdraw").click(); })()`,
    );
    await sarah.waitForFunction((l) => [...document.querySelectorAll("main li")].some((x) => x.textContent?.includes(l) && x.textContent.includes("Withdrawn")), { timeout: 60_000 }, `${lunch} B`);
    expect(true, "A claim can be withdrawn");

    await go(asad, "/expenses?status=submitted");
    const href2 = await asad.evaluate(
      (l) =>
        [...document.querySelectorAll<HTMLTableRowElement>("main tbody tr")]
          .find((r) => r.textContent?.includes(l) && r.textContent.includes("$24.50"))
          ?.querySelector("a")
          ?.getAttribute("href"),
      lunch,
    );
    await go(asad, href2!);
    await Promise.all([
      asad.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).catch(() => null),
      asad.evaluate(`[...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === "Approve").click()`),
    ]);
    t = await text(asad);
    expect(t.includes("Claim approved"), "A claim can be approved");

    await go(sarah, "/me/expenses");
    t = await text(sarah);
    expect(t.includes("Approved") && t.includes("Withdrawn") && t.includes("Rejected"), "Staff see approved, withdrawn and rejected claims");

    // Payroll tab summary and the filtered list behind View Expenses.
    const base = await personUrl(asad, "Sarah Nguyen");
    await go(asad, `${base}/payroll`);
    t = await text(asad);
    expect(/1 approved claim/.test(t) && t.includes("$24.50") && t.includes("View Expenses"), "The Payroll tab summarises approved expenses");
    const view = await asad.evaluate(`[...document.querySelectorAll("a")].find((a) => a.textContent.trim() === "View Expenses").getAttribute("href")`);
    await go(asad, view as string);
    t = await text(asad);
    expect(t.includes(lunch) && t.includes("Sarah Nguyen") && t.includes("Clear filters"), "View Expenses opens the list filtered to that person and period");

    // Categories.
    const cat = `E2E Cat ${stamp}`;
    await go(asad, "/settings/expenses");
    t = await text(asad);
    expect(t.includes("Meals") && t.includes("Standard"), "Expense categories are listed in settings");
    await asad.type('[data-action-form] input[name="name"]', cat);
    msg = await submitAndRead(asad, "[data-action-form]");
    expect(msg.includes("added"), "A category can be added");
    await go(asad, "/settings/expenses");
    await asad.evaluate(`document.querySelector('button[aria-label="Remove ${cat}"]').click()`);
    await new Promise((r) => setTimeout(r, 2500));
    await go(asad, "/settings/expenses");
    expect(!(await text(asad)).includes(cat), "An unused custom category can be removed");

    // Access: managers only for the module list.
    await go(sarah, "/expenses");
    expect(!(await text(sarah)).includes("Review and approve expense claims."), "Staff can't open the manager Expenses list");
  } finally {
    await db(async (c) => {
      const ids = (await c.query("select id from expense_claims where description like $1", [`E2E lunch ${stamp}%`])).rows.map((r) => r.id);
      const fileIds = ids.length ? (await c.query("select file_id from expense_attachments where claim_id = any($1)", [ids])).rows.map((r) => r.file_id) : [];
      await c.query("delete from expense_claims where id = any($1)", [ids]);
      if (fileIds.length) await c.query("delete from files where id = any($1)", [fileIds]);
      await c.query("delete from expense_categories where name like 'E2E Cat %'");
      await c.query("delete from notifications where title like 'Expense claim%' and created_at >= $1", [started]);
      await c.query("delete from audit_log where (action like 'expense.%' or action = 'settings.expense_category') and created_at >= $1", [started]);
      console.log(`restore: ${ids.length} claims, ${fileIds.length} receipts removed`);
    });
    await browser.close();
  }
  console.log("expenses: OK");
}

run(main);
