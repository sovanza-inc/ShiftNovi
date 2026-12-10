// Visitors (lead spec: Visitors, ZKTeco plan first, able to become its own module later). A visitor register: someone is
// expected, checks in on arrival (the host is told), and checks out when they leave. Pure, so the form, actions and page
// share it.

export type VisitorStatus = "expected" | "checked_in" | "checked_out" | "cancelled";
export const VISITOR_STATUS: Record<VisitorStatus, { label: string; tone: "info" | "success" | "neutral" | "warning" }> = {
  expected: { label: "Expected", tone: "info" },
  checked_in: { label: "On site", tone: "success" },
  checked_out: { label: "Left", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};
export const isVisitorStatus = (v: string): v is VisitorStatus => v in VISITOR_STATUS;

const isYmd = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const clean = (v: string) => v.trim().replace(/\s+/g, " ");

export type VisitorInput = { name: string; company: string; phone: string; purpose: string; expectedDate: string; hostId: string; siteId: string };
export type VisitorValue = { name: string; company: string; phone: string; purpose: string; expectedDate: string; hostId: string | null; siteId: string | null };

const UUID = /^[0-9a-f-]{36}$/;

export function parseVisitor(i: VisitorInput, today: string): { value: VisitorValue } | { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const name = clean(i.name);
  if (name.length < 2) errors.name = "Enter the visitor's name.";
  else if (name.length > 80) errors.name = "Keep the name to 80 characters.";
  const company = clean(i.company);
  if (company.length > 80) errors.company = "Keep the company to 80 characters.";
  const phone = clean(i.phone);
  if (phone && !/^[0-9+()\-\s]{6,20}$/.test(phone)) errors.phone = "Enter a phone number with digits only (6 to 20 characters).";
  const purpose = clean(i.purpose);
  if (purpose.length < 3) errors.purpose = "Say why they are visiting.";
  else if (purpose.length > 200) errors.purpose = "Keep the purpose to 200 characters.";
  if (!isYmd(i.expectedDate)) errors.expectedDate = "Enter the visit date.";
  else if (i.expectedDate < today) errors.expectedDate = "The visit date can't be in the past.";
  if (i.hostId && !UUID.test(i.hostId)) errors.hostId = "Choose who they are visiting.";
  if (i.siteId && !UUID.test(i.siteId)) errors.siteId = "Choose a site.";
  if (Object.keys(errors).length) return { errors };
  return { value: { name, company, phone, purpose, expectedDate: i.expectedDate, hostId: i.hostId || null, siteId: i.siteId || null } };
}

/** What can happen next to a visitor in each state. */
export const canCheckIn = (s: VisitorStatus) => s === "expected";
export const canCheckOut = (s: VisitorStatus) => s === "checked_in";
export const canCancel = (s: VisitorStatus) => s === "expected";

/** "1 h 5 min" for a visit length, or "" when it isn't over. */
export function visitLength(from: Date | null, to: Date | null) {
  if (!from || !to || to < from) return "";
  const m = Math.round((to.getTime() - from.getTime()) / 60_000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function visitorTotals(list: { status: VisitorStatus; expectedDate: string; checkedInAt: Date | null }[], today: string, tzDay: (d: Date) => string) {
  return {
    onSite: list.filter((v) => v.status === "checked_in").length,
    expectedToday: list.filter((v) => v.status === "expected" && v.expectedDate === today).length,
    visitedToday: list.filter((v) => (v.status === "checked_in" || v.status === "checked_out") && v.checkedInAt !== null && tzDay(v.checkedInAt) === today).length,
  };
}
