// End-to-end check of the leave workflow (EW7/EW8 → L3/L5 → roster). Run against a freshly seeded dev DB; it changes data.
import puppeteer, { type Browser, type Page } from "puppeteer-core";

const base = "http://localhost:3100";
const out = process.argv[2] ?? "shots";
const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
let step = 0;

async function settle(page: Page) {
  await page.waitForFunction(() => !document.querySelector("[aria-busy=true]") && document.querySelector("h1"), { timeout: 120_000 });
  await new Promise((r) => setTimeout(r, 500));
}
async function go(page: Page, path: string) {
  await page.goto(base + path, { waitUntil: "load", timeout: 120_000 });
  await settle(page);
}
async function clickAndWait(page: Page, selector: string) {
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.click(selector)]);
  await settle(page);
}
const shot = (page: Page, name: string) => page.screenshot({ path: `${out}/lv_${++step}_${name}.png`, fullPage: true });
const text = (page: Page) => page.evaluate(() => document.body.innerText);
function expect(cond: boolean, msg: string) {
  console.log(`${cond ? "PASS" : "FAIL"} ${msg}`);
  if (!cond) process.exitCode = 1;
}
async function session(browser: Browser, email: string) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 1024 });
  await page.goto(`${base}/login`, { waitUntil: "load", timeout: 120_000 });
  await page.type('input[name="email"]', email);
  await page.type('input[name="password"]', "ShiftNovi!2026");
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.click('button[type="submit"]')]);
  return page;
}
async function setDates(page: Page, start: string, end: string) {
  // React controls these inputs, so use the native setter and fire input events.
  // React controls these inputs, so use the native setter and fire input events (plain string: esbuild helpers don't exist in the page).
  await page.evaluate(`(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    for (const [name, v] of [["startDate", ${JSON.stringify(start)}], ["endDate", ${JSON.stringify(end)}]]) {
      const el = document.querySelector('input[name="' + name + '"]');
      setter.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
  })()`);
}
async function submitLeave(page: Page, type: string, start: string, end: string, note: string) {
  await go(page, "/me/leave/new");
  await page.select('select[name="leaveTypeId"]', await page.$eval('select[name="leaveTypeId"]', (s, t) => [...(s as HTMLSelectElement).options].find((o) => o.text === t)!.value, type));
  await setDates(page, start, end);
  await page.type('input[name="note"]', note);
  await page.click('form:has(select[name="leaveTypeId"]) button[type="submit"]');
  await page.waitForFunction(() => location.pathname === "/me/leave" || document.querySelector('[role="alert"]'), { timeout: 120_000 });
  await settle(page);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");
  const priya = await session(browser, "priya@acmecleaning.com.au");

  // Sarah is rostered every weekday this week; request Thursday-Friday.
  const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(d);
  const todayYmd = ymd(new Date());
  const dow = (new Date(`${todayYmd}T12:00:00Z`).getUTCDay() + 6) % 7;
  const thu = ymd(new Date(Date.parse(`${todayYmd}T12:00:00Z`) + (3 - dow + (dow >= 3 ? 7 : 0)) * 86400_000));
  const fri = ymd(new Date(Date.parse(`${thu}T12:00:00Z`) + 86400_000));

  await go(sarah, "/me/leave/new");
  await setDates(sarah, thu, fri);
  await new Promise((r) => setTimeout(r, 300));
  expect((await text(sarah)).includes("rostered on 2 shifts"), "Form warns about the two rostered shifts");
  await submitLeave(sarah, "Annual leave", thu, fri, "Moving house");
  let t = await text(sarah);
  expect(t.includes("Leave request sent") && t.includes("Pending"), "Sarah's request is pending");
  await shot(sarah, "sarah_sent");

  await submitLeave(sarah, "Personal/carer's leave", fri, fri, "Overlap test");
  expect((await text(sarah)).includes("already have leave requested"), "Overlapping request refused");
  await submitLeave(sarah, "Annual leave", "2027-01-04", "2027-02-26", "Long trip");
  expect((await text(sarah)).includes("balance is"), "Over-balance request refused");

  // Manager: Sarah's request shows two affected shifts; approve and open them.
  await go(priya, "/leave");
  const approveHref = await priya.evaluate(() => [...document.querySelectorAll("div")].reverse().find((c) => c.textContent?.includes("Sarah Nguyen") && c.querySelector("a[href*='approve=']"))?.querySelector("a[href*='approve=']")?.getAttribute("href"));
  expect(!!approveHref, "Sarah's request is in the manager queue");
  expect((await text(priya)).includes("2 rostered shifts affected"), "Roster impact shown");
  await go(priya, approveHref!);
  await shot(priya, "approve_dialog");
  await clickAndWait(priya, '[role="dialog"] button.bg-navy');
  expect((await text(priya)).includes("Leave approved"), "Leave approved");

  // Decline needs a reason.
  const declineHref = await priya.evaluate(() => document.querySelector("a[href*='decline=']")?.getAttribute("href"));
  await go(priya, declineHref!);
  await priya.$eval('[role="dialog"] textarea', (el) => el.removeAttribute("required"));
  await priya.$eval('[role="dialog"] textarea', (el) => el.removeAttribute("minlength"));
  await clickAndWait(priya, '[role="dialog"] button.bg-danger');
  expect((await text(priya)).includes("Add a short reason"), "Decline without a reason refused");
  await priya.type('[role="dialog"] textarea', "Short-staffed that day, sorry.");
  await clickAndWait(priya, '[role="dialog"] button.bg-danger');
  expect((await text(priya)).includes("Leave declined"), "Leave declined with a reason");

  // Roster: Sarah's Thursday shift became an open shift and her cell shows leave.
  await go(priya, "/roster");
  t = await text(priya);
  expect(Number(/Open shifts\s+(\d+)/.exec(t)?.[1]) >= 2, "Affected shifts are now open shifts");
  await shot(priya, "roster_after");

  // Can't roster Sarah on her approved leave day.
  await go(priya, `/roster?shift=new&day=${thu}`);
  await priya.select('[role="dialog"] select[name="employeeId"]', await priya.$eval('[role="dialog"] select[name="employeeId"]', (s) => [...(s as HTMLSelectElement).options].find((o) => o.text === "Sarah Nguyen")!.value));
  await priya.select('[role="dialog"] select[name="day"]', thu);
  await priya.click('[role="dialog"] button[type="submit"]');
  await priya.waitForSelector('[role="dialog"] [role="alert"]', { timeout: 60_000 });
  expect((await text(priya)).includes("approved leave"), "Shift on approved leave refused");

  await go(sarah, "/me/leave");
  t = await text(sarah);
  expect(t.includes("Approved"), "Sarah sees the approval");
  await shot(sarah, "sarah_after");

  await go(priya, "/leave/calendar");
  await shot(priya, "calendar_after");
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
