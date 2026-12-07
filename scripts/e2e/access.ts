// End-to-end check of People → Clock-In & Access and the Mobile Apps module (lead spec, Mobile plan §3–9). Run on a fresh seed.
import type { Page } from "puppeteer-core";
import { BASE, clickAndWait, expect, go, launch, PASSWORD, run, screenshots, session, text } from "./helpers";

const shot = screenshots("acc");
const waitText = (page: Page, s: string) => page.waitForFunction((x) => document.body.innerText.includes(x), { timeout: 120_000 }, s);

async function personTab(page: Page, name: string) {
  await go(page, `/people?q=${encodeURIComponent(name.split(" ")[0])}`);
  const href = await page.evaluate((n) => [...document.querySelectorAll<HTMLAnchorElement>("main a[href^='/people/']")].find((a) => a.textContent?.includes(n))?.getAttribute("href"), name);
  if (!href) throw new Error(`No person ${name}`);
  return `${href.replace(/\/personal$/, "")}/access`;
}

async function main() {
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");

  // Mobile Apps module: organisation defaults.
  await go(asad, "/mobile-apps");
  const nav = await asad.$eval("aside nav", (n) => (n as HTMLElement).innerText);
  expect(/OPERATIONS[\s\S]*Mobile Apps/i.test(nav), "Mobile Apps appears under Operations");
  await asad.click('input[name="outside"][value="warn"]');
  await asad.click('form[data-action-form] button[type="submit"]');
  await waitText(asad, "Mobile app settings saved");
  expect(true, "Organisation clock-in defaults saved");
  await shot(asad, "mobile_apps");

  // Invite Noah by email; the status follows the account state.
  const noah = await personTab(asad, "Noah Williams");
  await go(asad, noah);
  let t = await text(asad);
  expect(t.includes("Mobile App Access") && t.includes("Clock-In Settings") && t.includes("Mobile App Modules") && t.includes("Access History"), "Four sections shown");
  expect(t.includes("Not Invited"), "Status starts as Not Invited");
  await asad.click("form[data-action-form] button::-p-text(Send invitation)");
  await waitText(asad, "Invitation sent by email");
  const link = await asad.$eval('input[aria-label="Invite link"]', (i) => (i as HTMLInputElement).value);
  await go(asad, noah);
  t = await text(asad);
  expect(t.includes("Invitation Sent") && /Invitation sent\s+Email/.test(t), "Status and history show the invitation");
  await asad.click("form[data-action-form] button::-p-text(Resend invitation)");
  await waitText(asad, "Invitation resent");
  expect(true, "Invitation resent (old link cancelled)");
  const newLink = await asad.$eval('input[aria-label="Invite link"]', (i) => (i as HTMLInputElement).value);

  // The first link no longer works; the new one activates the account.
  const ctx = await browser.createBrowserContext();
  const guest = await ctx.newPage();
  await guest.goto(link.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "load" });
  expect((await text(guest)).toLowerCase().includes("expired"), "Replaced invitation link is refused");
  await guest.goto(newLink.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "load" });
  await guest.waitForSelector('input[name="password"]');
  await guest.type('input[name="password"]', PASSWORD);
  if (await guest.$('input[name="confirm"]')) await guest.type('input[name="confirm"]', PASSWORD);
  await Promise.all([guest.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), guest.click('button[type="submit"]')]);
  expect(guest.url().endsWith("/me"), "Noah activates his account from the link");
  await ctx.close();
  await go(asad, noah);
  t = await text(asad);
  expect(t.includes("Active") && t.includes("Account activated"), "Status becomes Active; activation in Access History");
  await shot(asad, "noah_active");

  // Sarah: custom clock-in settings and module permissions, then access off.
  const sarahTab = await personTab(asad, "Sarah Nguyen");
  await go(asad, sarahTab);
  await asad.click('input[name="mode"][value="custom"]');
  await asad.click('input[name="breaks"]');
  await asad.click("form[data-action-form] button::-p-text(Save clock-in settings)");
  await waitText(asad, "Custom clock-in settings saved");
  await asad.evaluate(() =>
    [...document.querySelectorAll<HTMLLabelElement>("label")]
      .find((l) => l.textContent?.trim() === "Leave")
      ?.querySelector("input")
      ?.click(),
  );
  await asad.click("form[data-action-form] button::-p-text(Save modules)");
  await waitText(asad, "Module permissions saved");
  await go(asad, sarahTab);
  t = await text(asad);
  expect(t.includes("Clock-in policy changed") && t.includes("Mobile module permissions changed") && t.includes("Custom for this person"), "Changes recorded in Access History");
  expect(!(await asad.$eval('input[name="breaks"]', (i) => (i as HTMLInputElement).checked)), "Custom setting kept after saving");
  await clickAndWait(asad, "button::-p-text(Disable mobile access)");
  expect((await text(asad)).includes("Access Disabled"), "Mobile access disabled");
  await shot(asad, "sarah_disabled");

  // Sarah can no longer clock in from the browser.
  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au", { geolocation: true });
  await go(sarah, "/me/clock");
  await clickAndWait(sarah, "form button.bg-navy");
  await sarah.setGeolocation({ latitude: -33.8737, longitude: 151.209, accuracy: 12 });
  await sarah.click('button[aria-label="Refresh location"]');
  await sarah.waitForFunction(() => document.body.innerText.includes("Within the site boundary"), { timeout: 30_000 });
  await sarah.click("button.min-w-28");
  await waitText(sarah, "turned off for you");
  expect(true, "Clock-in refused while mobile access is disabled");

  await browser.close();
}

run(main);
