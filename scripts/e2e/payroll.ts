// End-to-end check of People → Payroll and Settings → Payroll mapping (lead spec, Payroll tab §3–8). Run on a fresh seed.
import type { Page } from "puppeteer-core";
import { clickAndWait, expect, go, launch, run, screenshots, session, text } from "./helpers";

const shot = screenshots("pay");
const waitText = (page: Page, s: string) => page.waitForFunction((x) => document.body.innerText.includes(x), { timeout: 120_000 }, s);
const row = (page: Page, label: string) => page.evaluate((l) => [...document.querySelectorAll("tr")].find((r) => r.querySelector("td")?.textContent?.trim() === l)?.textContent ?? "", label);

async function main() {
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");

  await go(asad, "/people?q=Sarah");
  const href = await asad.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>("main a[href^='/people/']")].find((a) => a.textContent?.includes("Sarah Nguyen"))?.getAttribute("href"));
  const tab = `${href!.replace(/\/personal$/, "")}/payroll`;

  // Six sections; rates come from Pay Conditions; company defaults apply.
  await go(asad, tab);
  let t = await text(asad);
  expect(
    ["Payroll Integration", "Pay Categories", "Production Earnings", "Expenses", "Mileage", "Payroll History"].every((s) => t.includes(s)),
    "Six Payroll sections shown",
  );
  expect(t.includes("Not Connected") && t.includes("Eligible"), "Provider not connected; export eligible");
  expect(
    (await row(asad, "Overtime 1.5x")).includes("$51.75/hour") && (await row(asad, "Overtime 1.5x")).includes("Company default"),
    "Overtime rate derived from the base rate; company mapping applied",
  );
  expect((await row(asad, "Annual leave")).includes("ANNUAL"), "Leave maps by its payroll code");
  await shot(asad, "tab");

  // Removing a company default blocks exports for people paid under it.
  await go(asad, "/settings/payroll");
  await asad.$eval('input[name="map.ot20"]', (i) => ((i as HTMLInputElement).value = ""));
  await asad.click("form[data-action-form] button[type='submit']");
  await waitText(asad, "Payroll mappings saved.");
  await go(asad, tab);
  t = await text(asad);
  expect((await row(asad, "Overtime 2.0x")).includes("Mapping Required") && t.includes("Blocked: mapping required"), "Unmapped category blocks payroll export");

  // A per-person override fixes it and is audited.
  await go(asad, `${tab}?map=1`);
  await asad.type('[role="dialog"] input[name="map.ot20"]', "Overtime 2.0 (casual)");
  await clickAndWait(asad, '[role="dialog"] form button[type="submit"]');
  t = await text(asad);
  expect(t.includes("Payroll mapping saved.") && (await row(asad, "Overtime 2.0x")).includes("Set for this person") && t.includes("Eligible"), "Person override mapped; export eligible again");
  expect(t.includes("Mapping changed by Asad Khan"), "Mapping change recorded");

  // Exclude from exports.
  await clickAndWait(asad, "button::-p-text(Exclude from payroll exports)");
  expect((await text(asad)).includes("Excluded from exports"), "Person excluded from payroll exports");
  await shot(asad, "excluded");

  await browser.close();
}

run(main);
