// End-to-end check of the People module and the new navigation (lead spec, Dec 2026). Run on a fresh seed; it changes data.
import type { Page } from "puppeteer-core";
import { clickAndWait, expect, go, launch, run, screenshots, session, setControlled, settle, text } from "./helpers";

const shot = screenshots("ppl");

/** Submit a People form (onSubmit + transition) and wait for either navigation or an error message. */
async function save(page: Page) {
  const before = page.url();
  await page.click('main form button[type="submit"]');
  await new Promise((r) => setTimeout(r, 400));
  // Finished when we've navigated away, or the button is enabled again (the server answered with errors).
  await page.waitForFunction((u) => location.href !== u || !document.querySelector('main form button[type="submit"]')?.hasAttribute("disabled"), { timeout: 120_000 }, before);
  await settle(page);
}
const ymdPlus = (days: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date(Date.now() + days * 86400_000));

async function main() {
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");

  // New sidebar: grouped, no Exceptions/Employees, account menu top right.
  await go(asad, "/dashboard");
  const nav = await asad.$eval("aside nav", (n) => (n as HTMLElement).innerText);
  expect(/WORKFORCE[\s\S]*People[\s\S]*OPERATIONS[\s\S]*Sites[\s\S]*INSIGHTS[\s\S]*Novi AI[\s\S]*Customise Sidebar/i.test(nav) && !nav.includes("Exceptions"), "Sidebar follows the new grouped order");
  await asad.click('summary[aria-label="Account menu"]');
  const menu = await asad.$$eval('[role="menu"] a', (as) => as.map((a) => a.textContent));
  expect(JSON.stringify(menu) === JSON.stringify(["Billing", "Users", "Integrations", "Settings"]), "Account menu: Billing, Users, Integrations, Settings");

  // Add a contractor.
  await go(asad, "/people/new");
  await asad.click('input[value="contractor"]');
  await clickAndWait(asad, "button::-p-text(Continue)");
  expect(asad.url().endsWith("/people/new/contractor"), "Type picker opens the Personal tab");
  await asad.type('input[name="firstName"]', "Jordan");
  await asad.type('input[name="lastName"]', "Blake");
  await asad.type('input[name="code"]', "CON-42");
  await asad.type('input[name="mobile"]', "0412 345");
  await save(asad);
  let t = await text(asad);
  expect(t.includes("Use letters and numbers only") && t.includes("10-digit Australian number"), "Person ID and phone are validated");
  expect((await asad.$eval('input[name="firstName"]', (i) => (i as HTMLInputElement).value)) === "Jordan", "Typed values are kept after an error");
  await asad.$eval('input[name="code"]', (i) => ((i as HTMLInputElement).value = "emp1452"));
  await asad.$eval('input[name="mobile"]', (i) => ((i as HTMLInputElement).value = "0412 345 678"));
  await save(asad);
  expect((await text(asad)).includes("already used"), "Duplicate Person ID refused (ignoring case)");
  await asad.$eval('input[name="code"]', (i) => ((i as HTMLInputElement).value = "CON0042"));
  await shot(asad, "personal");
  await save(asad);
  expect(/\/people\/[0-9a-f-]{36}\/employment$/.test(asad.url()), "Save & Continue creates the person and opens Employment");
  const personUrl = asad.url().replace(/\/employment$/, "");

  // Employment rules.
  await asad.click('input[value="casual"]');
  await asad.type('input[name="jobTitle"]', "Window cleaner");
  await setControlled(asad, { startDate: "2026-12-01" });
  await asad.select('select[name="siteId"]', await asad.$eval('select[name="siteId"] option:nth-child(2)', (o) => (o as HTMLOptionElement).value));
  await asad.click('input[name="fixedTerm"]');
  await save(asad);
  expect((await text(asad)).includes("Fixed-term employment needs an end date"), "Fixed-term requires an end date");
  await asad.$eval('input[name="endDate"]', (i) => ((i as HTMLInputElement).value = "2027-06-30"));
  await shot(asad, "employment");
  await save(asad);
  expect(asad.url().endsWith("/pay"), "Employment saved; next tab is Pay Conditions");

  // Availability: unavailable tomorrow.
  await go(asad, personUrl.replace(/^https?:\/\/[^/]+/, "") + "/availability");
  await asad.$eval('[data-action-form] input[name="startDate"]', (i, d) => ((i as HTMLInputElement).value = d), ymdPlus(1));
  await asad.$eval('[data-action-form] input[name="endDate"]', (i, d) => ((i as HTMLInputElement).value = d), ymdPlus(1));
  await asad.type('[data-action-form] input[name="details"]', "Medical appointment");
  await asad.click('[data-action-form] button[type="submit"]');
  await asad.waitForFunction(() => document.body.innerText.includes("Temporary availability saved"), { timeout: 60_000 });
  await go(asad, personUrl.replace(/^https?:\/\/[^/]+/, "") + "/availability");
  expect((await text(asad)).includes("Medical appointment"), "Temporary unavailability listed");
  await shot(asad, "availability");

  // Roster refuses a shift on that day.
  await go(asad, `/roster?shift=new&day=${ymdPlus(1)}`);
  const opt = await asad.$$eval('[role="dialog"] select[name="employeeId"] option', (os) => os.map((o) => [(o as HTMLOptionElement).value, o.textContent]));
  const jordan = opt.find(([, n]) => n?.includes("Jordan"));
  expect(!!jordan, "New person can be rostered");
  if (jordan) {
    await asad.select('[role="dialog"] select[name="employeeId"]', jordan[0]!);
    const day = await asad.$eval('[role="dialog"] select[name="day"]', (s) => (s as HTMLSelectElement).value);
    if (day === ymdPlus(1)) {
      await asad.click('[role="dialog"] button[type="submit"]');
      await asad.waitForSelector('[role="dialog"] [role="alert"]', { timeout: 60_000 });
      expect((await text(asad)).includes("unavailable that day"), "Roster blocks a shift while unavailable");
    } else expect(true, "Roster check skipped (tomorrow is outside this roster week)");
  }

  // People list shows the contractor; filter by type.
  await go(asad, "/people?type=contractor");
  t = await text(asad);
  expect(t.includes("Jordan Blake") && t.includes("Contractor") && !t.includes("Sarah Nguyen"), "People list filters by person type");

  // Customise Sidebar hides a shortcut without removing access.
  await go(asad, "/settings/sidebar");
  await asad.click('input[name="show"][value="reports"]');
  await clickAndWait(asad, "button::-p-text(Save sidebar)");
  const nav2 = await asad.$eval("aside nav", (n) => (n as HTMLElement).innerText);
  expect(!nav2.includes("Reports"), "Hidden shortcut disappears from the sidebar");
  await go(asad, "/reports");
  expect((await text(asad)).includes("Saved and scheduled reports"), "Hidden module still opens");

  await go(asad, "/employees");
  expect(asad.url().endsWith("/people"), "Old Employees link redirects to People");
  await browser.close();
}

run(main);
