// End-to-end check of settings, users & invites, leave types, privacy, geofence and profile. Run on a fresh seed; it changes data.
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
/** Submit an ActionForm and wait for its status or error message. */
async function submitAndRead(page: Page, form: string) {
  await page.click(`${form} button[type="submit"]`);
  await new Promise((r) => setTimeout(r, 300));
  // Wait for the save to finish (button re-enabled) and its message to appear.
  await page.waitForFunction((f) => !document.querySelector(`${f} button[type="submit"]`)?.hasAttribute("disabled") && document.querySelector(`${f} [role="status"], ${f} [role="alert"]`), { timeout: 60_000 }, form);
  return page.$eval(`${form} [role="status"], ${form} [role="alert"]`, (el) => el.textContent ?? "");
}
const shot = (page: Page, name: string) => page.screenshot({ path: `${out}/set_${++step}_${name}.png`, fullPage: true });
const text = (page: Page) => page.evaluate(() => document.body.innerText);
function expect(cond: boolean, msg: string) {
  console.log(`${cond ? "PASS" : "FAIL"} ${msg}`);
  if (!cond) process.exitCode = 1;
}
async function session(browser: Browser, email: string, password = "ShiftNovi!2026") {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 1024 });
  await page.goto(`${base}/login`, { waitUntil: "load", timeout: 120_000 });
  await page.type('input[name="email"]', email);
  await page.type('input[name="password"]', password);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.click('button[type="submit"]')]);
  return page;
}
async function setValue(page: Page, selector: string, value: string) {
  await page.$eval(selector, (el) => ((el as HTMLInputElement).value = ""));
  await page.type(selector, value);
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
  const asad = await session(browser, "asad@acmecleaning.com.au");
  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");

  // S9 organisation
  await go(asad, "/settings");
  await setValue(asad, 'input[name="abn"]', "123");
  expect((await submitAndRead(asad, "[data-action-form]")).includes("11 digits"), "Invalid ABN refused");
  await setValue(asad, 'input[name="abn"]', "51 824 753 556");
  expect((await submitAndRead(asad, "[data-action-form]")).includes("saved"), "Organisation saved");
  await shot(asad, "organisation");

  // S7 rules
  await go(asad, "/settings/rules");
  await asad.select('select[name="roundingMin"]', "15");
  expect((await submitAndRead(asad, "[data-action-form]")).includes("Rules saved"), "Timesheet rules saved");
  await shot(asad, "rules");
  await clickAndWait(asad, "button::-p-text(Reset to defaults)");
  expect((await asad.$eval('select[name="roundingMin"]', (s) => (s as HTMLSelectElement).value)) === "0", "Rules reset to defaults");

  // S8 invite → accept → role change
  await go(asad, "/settings/users?invite=1");
  await asad.type('[role="dialog"] input[name="name"]', "Daniel Ito");
  await asad.type('[role="dialog"] input[name="email"]', "daniel.ito@acmecleaning.com.au");
  await asad.select('[role="dialog"] select[name="role"]', "manager");
  await submitAndRead(asad, '[role="dialog"] [data-action-form]');
  const link = await asad.$eval('input[aria-label="Invite link"]', (i) => (i as HTMLInputElement).value);
  expect(link.includes("/invite/"), "Invite link created");
  await shot(asad, "invite");
  const ctx = await browser.createBrowserContext();
  const guest = await ctx.newPage();
  await guest.setViewport({ width: 1440, height: 1024 });
  await guest.goto(link, { waitUntil: "load" });
  await settle(guest);
  await shot(guest, "accept_invite");
  await guest.type('input[name="password"]', "daniel-pass-2026");
  await guest.type('input[name="confirm"]', "daniel-pass-2026");
  await Promise.all([guest.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), guest.click('button[type="submit"]')]);
  await settle(guest);
  expect(guest.url().endsWith("/dashboard"), "Invitee signed in as a manager");
  await guest.goto(link, { waitUntil: "load" });
  await settle(guest);
  expect((await text(guest)).includes("isn’t valid"), "Invite link can't be reused");

  await go(asad, "/settings/users");
  expect((await text(asad)).includes("Daniel Ito"), "New user listed");
  const href = await asad.evaluate(() => [...document.querySelectorAll("tr")].find((r) => r.textContent?.includes("Daniel Ito"))?.querySelector("a")?.getAttribute("href"));
  await go(asad, href!);
  await asad.select('[role="dialog"] select[name="role"]', "employee");
  await clickAndWait(asad, '[role="dialog"] button[value="save"]');
  expect((await text(asad)).includes("Access updated"), "Role changed");
  await shot(asad, "users");

  // L5 leave types
  await go(asad, "/settings/leave-types?type=new");
  await asad.type('[role="dialog"] input[name="name"]', "Study leave");
  await asad.type('[role="dialog"] input[name="payrollCode"]', "STUDY");
  await clickAndWait(asad, '[role="dialog"] button[type="submit"]');
  expect((await text(asad)).includes("Study leave"), "Leave type added");
  await shot(asad, "leave_types");

  // C4 → S2: Sarah accepts v1, admin publishes v2, Sarah is asked again.
  await go(sarah, "/me/clock");
  await clickAndWait(sarah, "form button.bg-navy");
  await go(asad, "/privacy");
  expect((await text(asad)).includes("9 of 10 acknowledged"), "Biometric acknowledgements counted");
  await shot(asad, "privacy");
  await go(asad, "/privacy/location");
  await asad.$eval('textarea[name="noticeText"]', (t) => ((t as HTMLTextAreaElement).value += " We also record which site you chose."));
  expect((await submitAndRead(asad, "#notice [data-action-form]")).includes("Version 2 published"), "Notice version 2 published");
  await shot(asad, "location_settings");
  await go(sarah, "/me/clock");
  expect((await text(sarah)).includes("updated this notice"), "Employee asked to accept the new notice");

  // O2 geofence
  await go(asad, "/sites");
  const site = await asad.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.textContent?.trim() === "Head Office")?.getAttribute("href"));
  await go(asad, site!);
  await setValue(asad, 'input[name="radiusM"]', "200");
  await asad.click('button[type="submit"].bg-navy');
  await asad.waitForSelector('[role="status"]', { timeout: 60_000 });
  await new Promise((r) => setTimeout(r, 1500));
  await shot(asad, "geofence");
  await go(asad, "/sites");
  expect((await text(asad)).includes("200 m"), "Geofence radius saved");

  // EW10 profile
  await go(sarah, "/me/profile");
  await setValue(sarah, 'input[name="phone"]', "0400 111 222");
  expect((await submitAndRead(sarah, "[data-action-form]:has(input[name=phone])")).includes("Profile saved"), "Profile saved");
  await sarah.type('input[name="current"]', "wrong-password");
  await sarah.type('input[name="next"]', "new-password-123");
  await sarah.type('input[name="confirm"]', "new-password-123");
  expect((await submitAndRead(sarah, "[data-action-form]:has(input[name=current])")).includes("incorrect"), "Wrong current password refused");
  const exported = await sarah.evaluate(async () => {
    const r = await fetch("/me/profile/export");
    const j = await r.json();
    return { punches: j.punches.length, consents: j.consents.length, name: j.profile.firstName };
  });
  expect(exported.punches > 0 && exported.name === "Sarah", `Data export has ${exported.punches} punches and ${exported.consents} consent records`);
  await shot(sarah, "profile");
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
