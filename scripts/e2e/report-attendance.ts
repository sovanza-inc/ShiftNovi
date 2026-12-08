// End-to-end check of the Late arrivals, Absences and Missing punches reports. Read-only; does not reseed.
import { expect, go, launch, run, screenshots, session, text } from "./helpers";

const shot = screenshots("repatt");

async function status(page: import("puppeteer-core").Page, path: string) {
  return page.evaluate(async (u) => {
    const res = await fetch(u);
    return { status: res.status, type: res.headers.get("content-type") ?? "", body: (await res.text()).slice(0, 400) };
  }, path);
}

async function main() {
  const browser = await launch();
  const asad = await session(browser, "asad@acmecleaning.com.au");

  await go(asad, "/reports");
  let t = await text(asad);
  expect(t.includes("Late arrivals") && t.includes("Absences") && t.includes("Missing punches") && t.includes("Forms") && t.includes("Payroll readiness"), "Reports page lists the new reports");

  for (const [type, title, col] of [
    ["late", "Late arrivals report", "Minutes late"],
    ["absent", "Absences report", "Shift"],
    ["missing", "Missing punches report", "Issue"],
    ["forms", "Forms report", "Reviewed by"],
    ["payroll", "Payroll readiness report", "Payroll ID"],
  ] as const) {
    await go(asad, `/reports/${type}`);
    t = await text(asad);
    expect(t.includes(title), `${title} opens`);
    expect(t.includes("PDF") && t.includes("Excel") && t.includes("Export CSV"), `${title} has export buttons`);
    expect(t.includes("Pay period") && t.includes("Site"), `${title} has period and site filters`);
    expect(t.includes("Schedule report"), `${title} can be scheduled`);
    // The empty state replaces the table when there are no rows, so only check column names when there are rows.
    expect(t.includes("No results for these filters") || t.includes(col), `${title} shows rows or the empty state`);
    const csv = await status(asad, `/reports/${type}/export`);
    expect(csv.status === 200 && csv.type.startsWith("text/csv"), `${title} CSV export downloads`);
    const x = await status(asad, `/reports/${type}/export?format=xlsx`);
    expect(x.status === 200, `${title} Excel export downloads`);
  }
  await go(asad, "/reports/schedule?type=late");
  t = await text(asad);
  expect(t.includes("Schedule report") && t.includes("Late arrivals"), "Schedule form opens for the Late arrivals report");
  await shot(asad, "missing");

  const sarah = await session(browser, "sarah.nguyen@acmecleaning.com.au");
  await go(sarah, "/me");
  const denied = await status(sarah, "/reports/absent/export");
  expect(denied.status !== 200 || !denied.type.startsWith("text/csv"), "Staff can't download the absences report");

  await browser.close();
  console.log("report-attendance: OK");
}

run(main);
