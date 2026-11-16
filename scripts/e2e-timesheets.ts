// Temporary end-to-end check of the timesheet workflow (T2–T5). Run against a freshly seeded dev DB.
import puppeteer, { type Page } from "puppeteer-core";

const base = "http://localhost:3100";
const out = process.argv[2] ?? "shots";
const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
let step = 0;

async function settle(page: Page) {
  await page.waitForFunction(() => !document.querySelector("[aria-busy=true]") && document.querySelector("h1"), { timeout: 120_000 });
  await new Promise((r) => setTimeout(r, 600));
}
async function go(page: Page, path: string) {
  await page.goto(base + path, { waitUntil: "load", timeout: 120_000 });
  await settle(page);
}
async function shot(page: Page, name: string) {
  await page.screenshot({ path: `${out}/ts_${++step}_${name}.png`, fullPage: true });
}
async function clickAndWait(page: Page, selector: string) {
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.click(selector)]);
  await settle(page);
}
const text = (page: Page) => page.evaluate(() => document.body.innerText);
function expect(cond: boolean, msg: string) {
  console.log(`${cond ? "PASS" : "FAIL"} ${msg}`);
  if (!cond) process.exitCode = 1;
}
async function login(page: Page, email: string) {
  await page.goto(`${base}/login`, { waitUntil: "load", timeout: 120_000 });
  await page.type('input[name="email"]', email);
  await page.type('input[name="password"]', "ShiftNovi!2026");
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.click('button[type="submit"]')]);
}
async function openRow(page: Page, period: string, name: string) {
  await go(page, `/timesheets?period=${period}`);
  const href = await page.evaluate((n) => [...document.querySelectorAll("tr")].find((tr) => tr.textContent?.includes(n))?.querySelector<HTMLAnchorElement>("a[href^='/timesheets/']")?.getAttribute("href"), name);
  if (!href) throw new Error(`No row for ${name}`);
  await go(page, href);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, defaultViewport: { width: 1440, height: 1024 } });
  const page = await browser.newPage();
  await login(page, "priya@acmecleaning.com.au");

  // Current period: Noah forgot to clock out.
  await openRow(page, "2026-11-09", "Noah Williams");
  await shot(page, "noah_missing_out");
  expect((await text(page)).includes("Missing clock-out"), "Noah shows a missing clock-out");
  await clickAndWait(page, 'a[href*="punch=new"][href*="type=out"]');
  await shot(page, "add_punch_drawer");
  await page.$eval('[role="dialog"] input[name="time"]', (el) => ((el as HTMLInputElement).value = "16:35"));
  await page.type('[role="dialog"] textarea[name="reason"]', "Supervisor confirmed Noah left at 16:35.");
  await clickAndWait(page, '[role="dialog"] button[value="add"]');
  let t = await text(page);
  expect(!t.includes("Missing clock-out"), "Clock-out added; exception cleared");
  expect(t.includes("Edited"), "Manual punch shown as Edited");
  await shot(page, "noah_fixed");

  // Validation: reason too short is rejected.
  await go(page, page.url().replace(base, "").replace(/&.*$/, "") + "&punch=new");
  await page.$eval('[role="dialog"] textarea[name="reason"]', (el) => ((el as HTMLTextAreaElement).value = "abc"));
  await page.$eval('[role="dialog"] textarea[name="reason"]', (el) => el.removeAttribute("minlength"));
  await page.click('[role="dialog"] button[value="add"]');
  await page.waitForSelector('[role="dialog"] [role="alert"]', { timeout: 60_000 });
  expect(true, "Short reason rejected by the server");

  // Previous period: Olivia and Tom use cards (weak verification).
  for (const n of ["Olivia Patel", "Tom Riley"]) {
    await openRow(page, "2026-10-26", n);
    if (n === "Olivia Patel") await shot(page, "olivia_t3");
    expect(await page.$eval("form button.bg-navy, button.bg-navy", (b) => (b as HTMLButtonElement).disabled), `${n}: approve disabled while exceptions open`);
    await clickAndWait(page, 'form button.inline-flex.text-xs.font-medium.text-navy');
    await clickAndWait(page, "button.bg-navy");
    expect((await text(page)).includes("Timesheet approved"), `${n}: approved after confirming card punches`);
  }

  // T2: approve the rest, then lock (T5).
  await go(page, "/timesheets?period=2026-10-26");
  await clickAndWait(page, 'button[form="approve-form"]');
  t = await text(page);
  expect(/8 timesheets approved/.test(t), "Approve selected approved the remaining 8");
  await clickAndWait(page, 'a[href*="lock=1"]');
  await shot(page, "lock_dialog");
  await clickAndWait(page, '[role="dialog"] button.bg-navy');
  t = await text(page);
  expect(t.includes("Pay period locked"), "Pay period locked");
  await shot(page, "locked_list");
  await openRow(page, "2026-10-26", "Olivia Patel");
  t = await text(page);
  expect(t.includes("Hours are read-only") && !t.includes("Add punch"), "Locked timesheet is read-only");

  // Current period can't be locked yet.
  await go(page, "/timesheets?period=2026-11-09&lock=1");
  expect(await page.$eval('[role="dialog"] button.bg-navy', (b) => (b as HTMLButtonElement).disabled), "Open period can't be locked");

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
