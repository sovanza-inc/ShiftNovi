// End-to-end check of notifications (N1/N2) and reports (P1–P4). Run on a fresh seed; it changes data.
import type { Page } from "puppeteer-core";
import { clickAndWait, expect, go, launch, run, screenshots, session, text } from "./helpers";

const shot = screenshots("rep");

const bell = (page: Page) => page.$eval('a[aria-label^="Notifications"]', (a) => a.getAttribute("aria-label") ?? "");

async function main() {
  const browser = await launch();
  const priya = await session(browser, "priya@acmecleaning.com.au");
  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");

  // N1
  expect((await bell(priya)).includes("3 unread"), "Bell shows 3 unread for the manager");
  await go(priya, "/notifications");
  await shot(priya, "notifications");
  await clickAndWait(priya, "li form button");
  expect(priya.url().includes("/leave"), "Opening a notification goes to the leave queue");
  expect((await bell(priya)).includes("2 unread"), "Opened notification is marked read");
  await go(priya, "/notifications");
  await clickAndWait(priya, "button::-p-text(Mark all as read)");
  expect((await bell(priya)) === "Notifications", "Mark all as read clears the badge");

  // A real event: Sarah requests leave, Priya is notified.
  await go(sarah, "/me/leave/new");
  await sarah.evaluate(`(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    for (const [n, v] of [["startDate", "2027-01-11"], ["endDate", "2027-01-11"]]) { const el = document.querySelector('input[name="' + n + '"]'); setter.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); }
  })()`);
  await sarah.click('form:has(select[name="leaveTypeId"]) button[type="submit"]');
  await sarah.waitForFunction(() => location.pathname === "/me/leave", { timeout: 120_000 });
  await go(priya, "/notifications?filter=unread");
  expect((await text(priya)).includes("Sarah Nguyen requested leave"), "Manager notified of a new leave request");
  expect((await bell(sarah)).includes("unread"), "Employee has her own notifications");

  // N2
  await go(priya, "/notifications/preferences");
  await priya.click('input[name="reports.email"] + span');
  await clickAndWait(priya, "button::-p-text(Save preferences)");
  expect((await text(priya)).includes("Preferences saved") && !(await priya.$eval('input[name="reports.email"]', (i) => (i as HTMLInputElement).checked)), "Preferences saved");
  await shot(priya, "preferences");

  // P1–P2
  await go(priya, "/reports");
  expect((await text(priya)).includes("Weekly hours · all sites"), "Saved reports listed");
  await shot(priya, "library");
  await go(priya, "/reports/timesheet");
  expect((await priya.$$("tbody tr")).length >= 5 && (await text(priya)).includes("Total"), "Timesheet report has rows and totals");
  await shot(priya, "timesheet");
  await go(priya, "/reports/attendance?verify=weak");
  const verifies = await priya.$$eval("tbody tr td:nth-child(7)", (tds) => tds.map((t) => t.textContent ?? ""));
  expect(verifies.length > 0 && verifies.every((v) => v.includes("weak")), `Attendance filter shows only weak verification (${verifies.length} rows)`);
  await shot(priya, "attendance");
  await go(priya, "/reports/labour");
  expect((await text(priya)).includes("Est. cost"), "Labour cost report renders");
  await shot(priya, "labour");
  await go(priya, "/reports/leave");
  const csv = await priya.evaluate(async () => {
    const r = await fetch("/reports/timesheet/export");
    const bytes = new Uint8Array(await r.arrayBuffer());
    return { type: r.headers.get("content-type"), bom: bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf, body: new TextDecoder().decode(bytes) };
  });
  expect(csv.type?.includes("text/csv") === true && csv.bom && csv.body.includes("Employee,ID,Site"), "CSV export downloads with headers");

  // P3–P4
  await go(priya, "/reports/schedule?type=labour");
  await priya.type('input[name="recipients"]', "not-an-email");
  await priya.click('form button[type="submit"].bg-navy');
  await priya.waitForSelector('[role="alert"]', { timeout: 60_000 });
  expect((await text(priya)).includes("isn’t a valid email"), "Invalid recipient refused");
  await priya.$eval('input[name="recipients"]', (i) => ((i as HTMLInputElement).value = ""));
  await priya.type('input[name="recipients"]', "finance@acmecleaning.com.au");
  await shot(priya, "schedule");
  await clickAndWait(priya, 'form button[type="submit"].bg-navy');
  expect((await text(priya)).includes("Report saved") && (await text(priya)).includes("Labour cost · all sites"), "Schedule saved");
  await go(priya, "/reports/deliveries");
  expect((await text(priya)).includes("No deliveries yet"), "Delivery log is honest about email not being connected");
  await shot(priya, "deliveries");
  await browser.close();
}

run(main);
