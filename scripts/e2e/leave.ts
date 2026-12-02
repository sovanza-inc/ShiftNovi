// End-to-end check of the leave workflow (EW7/EW8 → L3/L5 → roster). Run against a freshly seeded dev DB; it changes data.
import type { Page } from "puppeteer-core";
import { clickAndWait, expect, go, launch, run, screenshots, session, setControlled, settle, text } from "./helpers";

const shot = screenshots("lv");

async function submitLeave(page: Page, type: string, start: string, end: string, note: string) {
  await go(page, "/me/leave/new");
  await page.select('select[name="leaveTypeId"]', await page.$eval('select[name="leaveTypeId"]', (s, t) => [...(s as HTMLSelectElement).options].find((o) => o.text === t)!.value, type));
  await setControlled(page, { startDate: start, endDate: end });
  await page.type('input[name="note"]', note);
  await page.click('form:has(select[name="leaveTypeId"]) button[type="submit"]');
  await page.waitForFunction(() => location.pathname === "/me/leave" || document.querySelector('[role="alert"]'), { timeout: 120_000 });
  await settle(page);
}

async function main() {
  const browser = await launch();
  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");
  const priya = await session(browser, "priya@acmecleaning.com.au");

  // Sarah is rostered every weekday up to 6 days ahead (seed). Request the first two consecutive weekdays after today.
  const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(d);
  const plus = (base: string, n: number) => ymd(new Date(Date.parse(`${base}T12:00:00Z`) + n * 86400_000));
  const weekday = (d: string) => ![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay());
  const todayYmd = ymd(new Date());
  const first = [1, 2, 3, 4, 5].map((n) => plus(todayYmd, n)).find((d) => weekday(d) && weekday(plus(d, 1)))!;
  const [thu, fri] = [first, plus(first, 1)];

  await go(sarah, "/me/leave/new");
  await setControlled(sarah, { startDate: thu, endDate: fri });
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
  const approveHref = await priya.evaluate(() =>
    [...document.querySelectorAll("div")]
      .reverse()
      .find((c) => c.textContent?.includes("Sarah Nguyen") && c.querySelector("a[href*='approve=']"))
      ?.querySelector("a[href*='approve=']")
      ?.getAttribute("href"),
  );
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
  await go(priya, `/roster?week=${thu}`);
  t = await text(priya);
  expect(Number(/Open shifts\s+(\d+)/.exec(t)?.[1]) >= 2, "Affected shifts are now open shifts");
  await shot(priya, "roster_after");

  // Can't roster Sarah on her approved leave day.
  await go(priya, `/roster?week=${thu}&shift=new&day=${thu}`);
  await priya.select(
    '[role="dialog"] select[name="employeeId"]',
    await priya.$eval('[role="dialog"] select[name="employeeId"]', (s) => [...(s as HTMLSelectElement).options].find((o) => o.text === "Sarah Nguyen")!.value),
  );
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

run(main);
