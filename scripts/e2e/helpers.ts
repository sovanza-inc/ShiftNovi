// Shared helpers for the end-to-end suites in this folder. Run them with `pnpm e2e` (see run.ts).
import puppeteer, { type Browser, type Page } from "puppeteer-core";

export const BASE = process.env.E2E_URL ?? "http://localhost:3100";
export const PASSWORD = "ShiftNovi!2026";
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
/** Screenshots go here (second CLI argument, default ./shots). */
export const OUT = process.argv[2] ?? "shots";

export function launch() {
  return puppeteer.launch({ executablePath: CHROME, headless: true });
}

/** Wait until the streamed page has rendered (the loading skeleton uses aria-busy). */
export async function settle(page: Page) {
  await page.waitForFunction(() => !document.querySelector("[aria-busy=true]") && document.querySelector("h1"), { timeout: 120_000 });
  await new Promise((r) => setTimeout(r, 500));
}

export async function go(page: Page, path: string) {
  await page.goto(BASE + path, { waitUntil: "load", timeout: 120_000 });
  await settle(page);
}

export async function clickAndWait(page: Page, selector: string) {
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.click(selector)]);
  await settle(page);
}

export const text = (page: Page) => page.evaluate(() => document.body.innerText);

/** Signed-in page in its own browser context (separate cookies), optionally allowed to read location. */
export async function session(browser: Browser, email: string, opts: { password?: string; geolocation?: boolean } = {}) {
  const ctx = await browser.createBrowserContext();
  if (opts.geolocation) await ctx.overridePermissions(BASE, ["geolocation"]);
  const page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 1024 });
  await page.goto(`${BASE}/login`, { waitUntil: "load", timeout: 120_000 });
  await page.type('input[name="email"]', email);
  await page.type('input[name="password"]', opts.password ?? PASSWORD);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.click('button[type="submit"]')]);
  if (page.url().includes("/login/verify")) await verifySignIn(page);
  return page;
}

/** Admins confirm sign-in with a code. In development the code is shown on the page (email/SMS aren't connected). */
export async function verifySignIn(page: Page, method: "sms" | "email" = "email") {
  await page.waitForSelector(`input[name="method"][value="${method}"]`, { timeout: 120_000 });
  await page.click(`input[name="method"][value="${method}"]`);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.click('button[type="submit"]')]);
  const code = await (await page.waitForSelector('[data-testid="dev-code"]', { timeout: 120_000 }))!.evaluate((el) => el.textContent ?? "");
  await page.type('input[name="code"]', code);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.click('form button[type="submit"]')]);
}

/** Numbered full-page screenshots, e.g. shots/lv_3_roster_after.png. */
export function screenshots(prefix: string) {
  let step = 0;
  return (page: Page, name: string) => page.screenshot({ path: `${OUT}/${prefix}_${++step}_${name}.png`, fullPage: true });
}

/** Record a check. Any failure makes the process exit non-zero. */
export function expect(cond: boolean, msg: string) {
  console.log(`${cond ? "PASS" : "FAIL"} ${msg}`);
  if (!cond) process.exitCode = 1;
}

/** Replace an uncontrolled input's value by typing. */
export async function setValue(page: Page, selector: string, value: string) {
  await page.$eval(selector, (el) => ((el as HTMLInputElement).value = ""));
  await page.type(selector, value);
}

/**
 * Set React-controlled inputs: use the native setter and fire input events. Passed as a string because
 * functions compiled by tsx reference helpers (__name) that don't exist inside the page.
 */
export async function setControlled(page: Page, values: Record<string, string>) {
  await page.evaluate(`(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    for (const [name, v] of Object.entries(${JSON.stringify(values)})) {
      const el = document.querySelector('input[name="' + name + '"]');
      setter.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
  })()`);
}

/** Submit an ActionForm and return its status or error message once the save has finished. */
export async function submitAndRead(page: Page, form = "[data-action-form]") {
  await page.click(`${form} button[type="submit"]`);
  await new Promise((r) => setTimeout(r, 300));
  await page.waitForFunction(
    (f) => !document.querySelector(`${f} button[type="submit"]`)?.hasAttribute("disabled") && document.querySelector(`${f} [role="status"], ${f} [role="alert"]`),
    { timeout: 60_000 },
    form,
  );
  return page.$eval(`${form} [role="status"], ${form} [role="alert"]`, (el) => el.textContent ?? "");
}

/** Run a suite's main, reporting crashes as failures. */
export function run(main: () => Promise<void>) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
