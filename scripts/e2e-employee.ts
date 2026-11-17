// End-to-end check of the employee web screens (EW2–EW6) and the manager approving a claim. Run on a fresh seed; it changes data.
import puppeteer, { type Browser, type Page } from "puppeteer-core";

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
async function clickAndWait(page: Page, selector: string) {
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.click(selector)]);
  await settle(page);
}
const shot = (page: Page, name: string) => page.screenshot({ path: `${out}/emp_${++step}_${name}.png`, fullPage: true });
const text = (page: Page) => page.evaluate(() => document.body.innerText);
function expect(cond: boolean, msg: string) {
  console.log(`${cond ? "PASS" : "FAIL"} ${msg}`);
  if (!cond) process.exitCode = 1;
}
async function session(browser: Browser, email: string) {
  const ctx = await browser.createBrowserContext();
  await ctx.overridePermissions(base, ["geolocation"]);
  const page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 1024 });
  await page.goto(`${base}/login`, { waitUntil: "load", timeout: 120_000 });
  await page.type('input[name="email"]', email);
  await page.type('input[name="password"]', "ShiftNovi!2026");
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.click('button[type="submit"]')]);
  return page;
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");
  const priya = await session(browser, "priya@acmecleaning.com.au");

  // C4: location notice first.
  await go(sarah, "/me/clock");
  expect((await text(sarah)).includes("Location notice"), "Location notice shown before first use");
  await clickAndWait(sarah, "form button.bg-navy");
  expect((await text(sarah)).includes("Your current site"), "Clock panel after accepting");

  // EW3: 600 m away is refused.
  await sarah.setGeolocation({ latitude: -33.8788, longitude: 151.2093, accuracy: 10 });
  await sarah.click('button[aria-label="Refresh location"]');
  await sarah.waitForFunction(() => document.body.innerText.includes("Outside the site boundary"), { timeout: 30_000 });
  await new Promise((r) => setTimeout(r, 1500));
  await shot(sarah, "clock_outside");
  const disabled = await sarah.$$eval("main button.h-10, button.min-w-28", (bs) => bs.every((b) => (b as HTMLButtonElement).disabled));
  expect(disabled, "Clock buttons disabled outside the boundary");

  // EW2: inside, clock in.
  await sarah.setGeolocation({ latitude: -33.8737, longitude: 151.209, accuracy: 12 });
  await sarah.click('button[aria-label="Refresh location"]');
  await sarah.waitForFunction(() => document.body.innerText.includes("Within the site boundary"), { timeout: 30_000 });
  const before = (await text(sarah)).match(/(\d+) recorded event/)?.[1];
  const label = await sarah.$eval("button.min-w-28", (b) => b.textContent);
  await sarah.click("button.min-w-28");
  await sarah.waitForSelector('[role="status"]', { timeout: 60_000 });
  await sarah.waitForFunction((n) => document.body.innerText.match(/(\d+) recorded event/)?.[1] !== n, { timeout: 60_000 }, before);
  await new Promise((r) => setTimeout(r, 1500));
  expect(true, `${label} recorded from the browser inside the boundary`);
  await shot(sarah, "clock_inside");

  // EW4 / EW6.
  await go(sarah, "/me/roster");
  expect((await text(sarah)).includes("Today"), "My roster marks today");
  await shot(sarah, "my_roster");
  await go(sarah, "/me/timesheets");
  expect((await text(sarah)).includes("Shifts worked"), "My timesheets renders");
  await shot(sarah, "my_timesheets");

  // EW5: claim the Head Office evening shift.
  await go(sarah, "/me/open-shifts");
  await shot(sarah, "open_shifts");
  await clickAndWait(sarah, "button::-p-text(Claim shift)");
  expect((await text(sarah)).includes("Waiting for manager"), "Claim is pending");

  // Manager approves it from the roster drawer.
  await go(priya, "/roster");
  expect((await text(priya)).includes("1 claim to review"), "Roster flags the claim");
  const href = await priya.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.textContent?.includes("claim to review"))?.getAttribute("href"));
  await go(priya, href!);
  await shot(priya, "claim_drawer");
  await clickAndWait(priya, '[role="dialog"] form button.bg-navy.h-8');
  expect(!(await text(priya)).includes("claim to review"), "Claim approved and shift assigned");

  await go(sarah, "/me/open-shifts?tab=claims");
  expect((await text(sarah)).includes("Approved · on your roster"), "Sarah sees the approval");
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
