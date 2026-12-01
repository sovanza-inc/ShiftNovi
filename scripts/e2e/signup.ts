// End-to-end check of sign-up, plans, checkout, the Set Up Guide, billing and admin sign-in verification (lead spec, Dec 2026).
import type { Page } from "puppeteer-core";
import { totp } from "../../src/lib/auth/totp";
import { BASE, clickAndWait, expect, go, launch, PASSWORD, run, screenshots, session, text } from "./helpers";

const shot = screenshots("su");

async function submit(page: Page, selector = 'main form button[type="submit"]') {
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }).catch(() => null), page.click(selector)]);
  await new Promise((r) => setTimeout(r, 600));
}

async function main() {
  const browser = await launch();
  const stamp = Date.now().toString(36);
  const email = `owner+${stamp}@example.com`;

  // W1: create an account.
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 1024 });
  await page.goto(`${BASE}/signup`, { waitUntil: "load", timeout: 120_000 });
  await shot(page, "create_account");
  await page.type('input[name="firstName"]', "Jamie");
  await page.type('input[name="email"]', email);
  await page.type('input[name="password"]', "short");
  await submit(page);
  let t = await text(page);
  expect(t.includes("Enter your last name.") && t.includes("Use at least 10 characters."), "Sign-up validates required fields and password length");
  expect((await page.$eval('input[name="email"]', (i) => (i as HTMLInputElement).value)) === email, "Typed values are kept after an error");
  await page.type('input[name="lastName"]', "Rivera");
  await page.type('input[name="password"]', PASSWORD);
  await page.select('select[name="referral"]', "search");
  await submit(page);
  await page.waitForFunction(() => location.pathname === "/signup/plan", { timeout: 120_000 });
  await page.waitForFunction(() => document.body.innerText.includes("Minimum 10 people"), { timeout: 120_000 });
  expect(true, "Account created; plan selection opens");
  await shot(page, "choose_plan");

  // W2A3: ZKTeco + Mobile, 15 people, one device.
  await go(page, "/signup/plan/zkteco");
  const due = () => page.$eval('[data-testid="due-today"]', (e) => e.textContent ?? "");
  expect((await due()).includes("$740.00"), "10 people + 1 FaceDepot 4A = $740.00 today");
  for (let i = 0; i < 5; i++) await page.click('button[aria-label="More people"]');
  expect((await due()).includes("$785.00"), "Order summary updates live (15 people: $785.00)");
  await shot(page, "zkteco_setup");
  await submit(page);
  await page.waitForFunction(() => location.pathname === "/signup/payment", { timeout: 120_000 });
  await page.waitForSelector('[data-testid="total-due"]', { timeout: 120_000 });
  await shot(page, "payment");
  expect((await page.$eval('[data-testid="total-due"]', (e) => e.textContent ?? "")).includes("$863.50"), "Payment shows the total with 10% GST ($863.50)");
  await go(page, "/dashboard");
  expect(page.url().endsWith("/signup/payment"), "Workspace stays closed until payment");
  await page.click("button::-p-text(Simulate successful payment)");
  await page.waitForFunction(() => document.body.innerText.includes("Payment confirmed"), { timeout: 120_000 });
  t = await text(page);
  expect(t.includes("Payment confirmed") && t.includes("Tax invoice SN-"), "Payment confirmed and invoice issued");
  await shot(page, "payment_confirmed");

  // G1: Set Up Guide.
  await go(page, "/dashboard");
  await shot(page, "guide");
  t = await text(page);
  expect(t.includes("Welcome, Jamie") && t.includes("0 of 5 complete"), "Dashboard opens with the Set Up Guide");
  await page.type('input[name="name"]', "Rivera Facilities Pty Ltd");
  await page.type('input[name="abn"]', "12 345 678 901");
  await submit(page, 'section[aria-label="Set Up Guide"] form button[type="submit"]');
  expect((await text(page)).includes("That ABN isn't valid"), "Invalid ABN refused by checksum");
  await page.click('input[name="abn"]', { count: 3 });
  await page.type('input[name="abn"]', "51 824 753 556");
  expect((await text(page)).includes("Valid ABN"), "Valid ABN recognised as it's typed");
  await page.type('input[name="address"]', "1 George St, Sydney NSW 2000");
  await shot(page, "guide_org_step");
  await submit(page, 'section[aria-label="Set Up Guide"] form button[type="submit"]');
  await go(page, "/dashboard");
  expect((await page.$eval('[data-testid="setup-progress"]', (e) => e.textContent ?? "")).includes("1 of 5"), "Organisation step completes the first step");
  await clickAndWait(page, "button::-p-text(Skip for now)");
  expect((await text(page)).includes("Skipped"), "Optional step can be skipped");
  await shot(page, "guide_progress");

  // W6a: billing and the tax invoice.
  await go(page, "/billing");
  t = await text(page);
  expect(t.includes("ZKTeco + Mobile Apps") && t.includes("Paid") && t.includes("$863.50"), "Billing lists the plan and the paid invoice");
  await clickAndWait(page, "a::-p-text(View)");
  t = await text(page);
  // Bill-to details are fixed at issue time (before the organisation name was set).
  expect(t.includes("Tax invoice") && t.includes("GST (10%)") && t.includes("$78.50") && t.includes("Jamie's workspace"), "Tax invoice shows GST and the bill-to details at issue");
  await shot(page, "invoice");
  await ctx.close();

  // A2: the new admin now verifies every sign-in; a wrong code is refused.
  const ctx2 = await browser.createBrowserContext();
  const p2 = await ctx2.newPage();
  await p2.setViewport({ width: 1440, height: 1024 });
  await p2.goto(`${BASE}/login`, { waitUntil: "load", timeout: 120_000 });
  await p2.type('input[name="email"]', email);
  await p2.type('input[name="password"]', PASSWORD);
  await Promise.all([p2.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), p2.click('button[type="submit"]')]);
  expect(p2.url().endsWith("/login/verify") && (await text(p2)).includes("Verify your sign-in"), "Admin sign-in asks for verification");
  await p2.waitForSelector('input[name="method"][value="email"]', { timeout: 120_000 });
  await shot(p2, "verify_choose");
  await p2.click('input[name="method"][value="email"]');
  await Promise.all([p2.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), p2.click('button[type="submit"]')]);
  await p2.waitForSelector('input[name="code"]', { timeout: 120_000 });
  await p2.type('input[name="code"]', "000000");
  await p2.click('form button[type="submit"]');
  await p2.waitForSelector('[role="alert"]', { timeout: 60_000 });
  expect((await text(p2)).includes("isn't right"), "Wrong code refused");
  await go(p2, "/dashboard");
  expect(p2.url().includes("/login"), "No session before the code is verified");
  await ctx2.close();
  const admin = await session(browser, email);
  expect(admin.url().endsWith("/dashboard"), "Correct code signs the admin in");

  // Staff don't verify.
  const priya = await session(browser, "priya@acmecleaning.com.au");
  expect(priya.url().endsWith("/dashboard"), "Managers sign in with just a password");

  // Authenticator app: enrol with the QR/secret, then sign in with it.
  const ctx3 = await browser.createBrowserContext();
  const p3 = await ctx3.newPage();
  await p3.setViewport({ width: 1440, height: 1024 });
  await p3.goto(`${BASE}/login`, { waitUntil: "load", timeout: 120_000 });
  await p3.type('input[name="email"]', "asad@acmecleaning.com.au");
  await p3.type('input[name="password"]', PASSWORD);
  await Promise.all([p3.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), p3.click('button[type="submit"]')]);
  await p3.waitForSelector('input[name="method"][value="totp"]', { timeout: 120_000 });
  await p3.click('input[name="method"][value="totp"]');
  await Promise.all([p3.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), p3.click('button[type="submit"]')]);
  const secretEl = await p3.waitForSelector('[data-testid="totp-secret"]', { timeout: 120_000 });
  const secret = (await secretEl!.evaluate((e) => e.textContent ?? "")).replace(/\s/g, "");
  expect(secret.length >= 32 && (await p3.$("svg")) !== null, "Authenticator set-up shows a QR code and key");
  await shot(p3, "totp_enrol");
  await p3.type('input[name="code"]', totp(secret));
  await Promise.all([p3.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), p3.click('form button[type="submit"]')]);
  expect(p3.url().endsWith("/dashboard"), "Authenticator code signs in and is saved");
  await go(p3, "/settings/security");
  expect((await text(p3)).includes("Authenticator app") && (await text(p3)).includes("Set up"), "Security settings show the authenticator");
  await shot(p3, "security");

  // W2A2: Mobile Apps starts a free trial with nothing due today.
  const ctx4 = await browser.createBrowserContext();
  const p4 = await ctx4.newPage();
  await p4.setViewport({ width: 1440, height: 1024 });
  await p4.goto(`${BASE}/signup`, { waitUntil: "load", timeout: 120_000 });
  await p4.type('input[name="firstName"]', "Kai");
  await p4.type('input[name="lastName"]', "Tran");
  await p4.type('input[name="email"]', `trial+${stamp}@example.com`);
  await p4.type('input[name="password"]', PASSWORD);
  await submit(p4);
  await p4.waitForFunction(() => location.pathname === "/signup/plan", { timeout: 120_000 });
  await go(p4, "/signup/plan/mobile");
  await p4.click('input[name="payroll"]');
  expect((await p4.$eval('[data-testid="due-today"]', (e) => e.textContent ?? "")).includes("$0.00") && (await text(p4)).includes("$80.00"), "Mobile trial: $0.00 today, $80.00/month after");
  await shot(p4, "mobile_trial");
  await submit(p4);
  await p4.waitForFunction(() => document.body.innerText.includes("Your free trial has started"), { timeout: 120_000 });
  expect((await text(p4)).includes("Your free trial has started"), "Free trial started without payment");

  await browser.close();
}

run(main);
