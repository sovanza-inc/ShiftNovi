// Dev seed: one demo workspace (Acme Cleaning) with a login per role, a published roster and
// realistic punches for the previous and current fortnight. Run: pnpm db:seed
import { config } from "dotenv";
config({ path: ".env.local" });

import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as s from "./schema";
import { gstOn, quote } from "../lib/billing/plans";
import { DEFAULT_CATEGORIES } from "../lib/documents/rules";
import { startOfToday, zonedToUtc } from "../lib/dates";

const DEV_PASSWORD = "ShiftNovi!2026";
const TZ = "Australia/Sydney";
const PERIOD_ANCHOR = "2026-10-26"; // Monday; fortnightly pay periods

type Verify = "face" | "fingerprint" | "card" | "password";
type Person = {
  first: string;
  last: string;
  title: string;
  site: "hq" | "parramatta" | "adelaide";
  start: number; // rostered start hour
  rate: string;
  photo?: string;
  verify: Verify;
  saturdays?: boolean;
  lateOften?: boolean;
};

const PEOPLE: Person[] = [
  { first: "Sarah", last: "Nguyen", title: "Cleaner", site: "hq", start: 6, rate: "34.50", verify: "face" },
  { first: "Liam", last: "Nguyen", title: "Supervisor", site: "parramatta", start: 7, rate: "44.00", photo: "/avatars/liam.png", verify: "fingerprint", saturdays: true },
  { first: "Emma", last: "Wilson", title: "Cleaner", site: "hq", start: 6, rate: "34.50", photo: "/avatars/emma.png", verify: "face" },
  { first: "Olivia", last: "Patel", title: "Cleaner", site: "adelaide", start: 7, rate: "34.50", photo: "/avatars/olivia.png", verify: "card", lateOften: true },
  { first: "Noah", last: "Williams", title: "Cleaner", site: "hq", start: 8, rate: "34.50", photo: "/avatars/noah.png", verify: "face" },
  { first: "Amelia", last: "Chen", title: "Team lead", site: "parramatta", start: 14, rate: "39.00", photo: "/avatars/amelia.png", verify: "face" },
  { first: "Jack", last: "Thompson", title: "Cleaner", site: "adelaide", start: 14, rate: "34.50", verify: "face" },
  { first: "Tom", last: "Riley", title: "Cleaner", site: "parramatta", start: 7, rate: "34.50", verify: "card", saturdays: true },
  { first: "Mia", last: "Patel", title: "Cleaner", site: "adelaide", start: 6, rate: "34.50", verify: "fingerprint" },
  { first: "Ava", last: "Wilson", title: "Cleaner", site: "hq", start: 14, rate: "34.50", verify: "face" },
];

/** Deterministic pseudo-random so every seed run produces the same history. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function sydneyDate(d: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
}

function addDays(ymd: string, days: number) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool, { schema: s });
  const rand = rng(42);
  const now = new Date();
  const today = sydneyDate(now);

  await db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.bypass_rls', 'on', true)`);
    await tx.execute(sql`truncate tenants, users, unknown_devices restart identity cascade`);

    const hash = await bcrypt.hash(DEV_PASSWORD, 10);
    const [tenant] = await tx
      .insert(s.tenants)
      .values({
        name: "Acme Cleaning Pty Ltd",
        slug: "acme-cleaning",
        planCode: "zkteco",
        payrollAddon: true,
        payPeriodStart: PERIOD_ANCHOR,
        payPeriodDays: 14,
        abn: "51824753556",
        address: "12 Park Street, Sydney NSW 2000",
        // The demo workspace is already set up, so its Set Up Guide is closed.
        setupGuide: { dismissed: true },
        // Payroll mapping defaults (Settings → Payroll mapping); leave types map by their payroll codes.
        payrollMappings: { ordinary: "Ordinary Time", ot15: "Overtime 1.5", ot20: "Overtime 2.0" },
      })
      .returning();

    const [, asad, priya, sarah] = await tx
      .insert(s.users)
      .values([
        { email: "owner@shiftnovi.dev", name: "Platform Owner", passwordHash: hash, isSuperAdmin: true },
        { email: "asad@acmecleaning.com.au", name: "Asad Khan", passwordHash: hash, phone: "+61412000111" },
        { email: "priya@acmecleaning.com.au", name: "Priya Shah", passwordHash: hash, photoUrl: "/avatars/priya.png" },
        { email: "sarah.nguyen@acmecleaning.com.au", name: "Sarah Nguyen", passwordHash: hash },
      ])
      .returning();

    await tx.insert(s.memberships).values([
      { tenantId: tenant.id, userId: asad.id, role: "admin" },
      { tenantId: tenant.id, userId: priya.id, role: "manager" },
      { tenantId: tenant.id, userId: sarah.id, role: "employee" },
    ]);

    // Billing: an annual ZKTeco + Mobile subscription paid a month ago, with its tax invoice.
    const order = { plan: "zkteco" as const, cycle: "annual" as const, people: 25, payroll: true, device: "facedepot_4a" as const, devices: 2 };
    const paidAt = new Date(now.getTime() - 30 * 86400_000);
    const renews = new Date(paidAt.getTime() + 365 * 86400_000);
    await tx
      .insert(s.subscriptions)
      .values({ tenantId: tenant.id, planCode: "zkteco", cycle: "annual", seats: 25, payrollAddon: true, deviceModel: "facedepot_4a", devices: 2, status: "active", currentPeriodEnd: renews });
    const q = quote(order);
    const subtotal = q.lines.reduce((t, l) => t + l.amountCents, 0) - q.discountCents;
    await tx.insert(s.invoices).values({
      tenantId: tenant.id,
      number: "SN-000999",
      status: "paid",
      issuedAt: paidAt,
      paidAt,
      periodStart: sydneyDate(paidAt),
      periodEnd: sydneyDate(new Date(renews.getTime() - 86400_000)),
      lines: q.lines.map(({ description, quantity, unitCents, amountCents }) => ({ description, quantity, unitCents, amountCents })),
      discountCents: q.discountCents,
      subtotalCents: subtotal,
      gstCents: gstOn(subtotal),
      totalCents: subtotal + gstOn(subtotal),
      billTo: { name: "Acme Cleaning Pty Ltd", email: "asad@acmecleaning.com.au", abn: "51824753556", address: "12 Park Street, Sydney NSW 2000" },
    });

    const [hq, parramatta, adelaide] = await tx
      .insert(s.sites)
      .values([
        { tenantId: tenant.id, name: "Head Office", address: "12 Park Street, Sydney NSW 2000", latitude: "-33.873400", longitude: "151.209300", budgetHours: 310 },
        { tenantId: tenant.id, name: "Parramatta", address: "1 Smith Street, Parramatta NSW 2150", latitude: "-33.815000", longitude: "151.003000", budgetHours: 240 },
        { tenantId: tenant.id, name: "Adelaide", address: "50 Grenfell Street, Adelaide SA 5000", latitude: "-34.924000", longitude: "138.602000", timezone: "Australia/Adelaide", budgetHours: 240 },
      ])
      .returning();
    const siteOf = { hq, parramatta, adelaide };

    const [crewA, supervisors] = await tx
      .insert(s.teams)
      .values([
        { tenantId: tenant.id, siteId: hq.id, name: "Crew A", managerUserId: priya.id },
        { tenantId: tenant.id, siteId: parramatta.id, name: "Supervisors", managerUserId: priya.id },
      ])
      .returning();

    const emps = await tx
      .insert(s.employees)
      .values(
        PEOPLE.map((p, i) => ({
          tenantId: tenant.id,
          userId: p.first === "Sarah" ? sarah.id : null,
          // Person ID: 1–9 letters or digits (People module rule).
          code: `EMP${1452 + i}`,
          firstName: p.first,
          lastName: p.last,
          jobTitle: p.title,
          email: `${p.first}.${p.last}@acmecleaning.com.au`.toLowerCase(),
          siteId: siteOf[p.site].id,
          teamId: p.title === "Supervisor" ? supervisors.id : crewA.id,
          hourlyRate: p.rate,
          photoUrl: p.photo ?? null,
          startedOn: "2026-03-02",
          personType: "employee" as const,
          employmentType: p.title === "Cleaner" ? (i % 3 === 0 ? ("full_time" as const) : ("casual" as const)) : ("full_time" as const),
          employmentStatus: "active" as const,
          gender: ["Female", "Male", "Female", "Female", "Male", "Female", "Male", "Male", "Female", "Female"][i],
          tags: p.title === "Cleaner" ? ["Cleaning"] : ["Leadership"],
          regularAvailability: {
            effectiveFrom: "2026-03-02",
            days: Object.fromEntries(
              (p.saturdays ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5]).map((d) => [
                String(d),
                [{ from: `${String(Math.max(p.start - 1, 0)).padStart(2, "0")}:00`, until: `${String(Math.min(p.start + 9, 23)).padStart(2, "0")}:00` }],
              ]),
            ),
          },
        })),
      )
      .returning();
    // Reporting lines: Liam (supervisor) manages Parramatta; Amelia backs him up.
    const liam = emps[PEOPLE.findIndex((p) => p.first === "Liam")];
    const amelia = emps[PEOPLE.findIndex((p) => p.first === "Amelia")];
    for (const e of emps)
      if (e.id !== liam.id)
        await tx
          .update(s.employees)
          .set({ managerId: liam.id, secondaryManagerId: e.id === amelia.id ? null : amelia.id })
          .where(eq(s.employees.id, e.id));

    const [frontGate, parraT, lobby] = await tx
      .insert(s.devices)
      .values([
        {
          tenantId: tenant.id,
          siteId: hq.id,
          serialNumber: "CKPG203560142",
          name: "Head Office · Front gate",
          model: "SpeedFace-V4L Pro",
          status: "online",
          firmware: "ZAM180-NF-Ver1.0.6",
          lastSeenAt: now,
          info: { users: "4", faces: "4", fingerprints: "6", records: "1520" },
        },
        {
          tenantId: tenant.id,
          siteId: parramatta.id,
          serialNumber: "CKPG203560177",
          name: "Parramatta · Entry",
          model: "SpeedFace-V4L Pro",
          status: "online",
          firmware: "ZAM180-NF-Ver1.0.6",
          lastSeenAt: now,
          info: { users: "3", faces: "3", fingerprints: "5", records: "980" },
        },
        {
          tenantId: tenant.id,
          siteId: adelaide.id,
          serialNumber: "AJYS221460033",
          name: "Adelaide · Lobby",
          model: "FaceDepot 4A",
          status: "offline",
          firmware: "ZLM60-Ver4.2.1",
          lastSeenAt: new Date(now.getTime() - 3 * 3600_000),
          info: { users: "3", faces: "3", records: "720" },
        },
      ])
      .returning();
    const deviceOf = { hq: frontGate, parramatta: parraT, adelaide: lobby };

    await tx
      .insert(s.deviceUsers)
      .values(emps.map((e, i) => ({ tenantId: tenant.id, deviceId: deviceOf[PEOPLE[i].site].id, pin: String(101 + i), name: `${e.firstName} ${e.lastName}`, employeeId: e.id })));

    // Published roster and punches from the start of the previous pay period up to now.
    const shiftRows: (typeof s.shifts.$inferInsert)[] = [];
    const punchRows: (typeof s.punches.$inferInsert)[] = [];
    const at = (ymd: string, minutes: number, tz: string) => zonedToUtc(`${ymd} ${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}:00`, tz)!;

    // Noah forgot to clock out on a recent weekday (an open exception in the current pay period).
    let forgotDay = addDays(today, -2);
    while ([0, 6].includes(new Date(`${forgotDay}T12:00:00Z`).getUTCDay())) forgotDay = addDays(forgotDay, -1);

    // Mia took approved personal leave last Wednesday, so she has no shift or punches that day.
    const weekday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
    const miaLeaveDay = addDays(today, -((weekday(today) + 6) % 7) - 5);

    for (let day = PERIOD_ANCHOR; day <= addDays(today, 6); day = addDays(day, 1)) {
      const weekday = new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 Sun … 6 Sat
      PEOPLE.forEach((p, i) => {
        const works = (weekday >= 1 && weekday <= 5) || (weekday === 6 && p.saturdays);
        if (!works) return;
        if (p.first === "Mia" && day === miaLeaveDay) return;
        const site = siteOf[p.site];
        const startMin = p.start * 60;
        const endMin = startMin + 8 * 60;
        const startsAt = at(day, startMin, site.timezone);
        const endsAt = at(day, endMin, site.timezone);
        shiftRows.push({ tenantId: tenant.id, employeeId: emps[i].id, siteId: site.id, teamId: emps[i].teamId, startsAt, endsAt, breakMinutes: 30, role: p.title, status: "published" });

        if (day > today) return;
        const late = p.lateOften && rand() < 0.45;
        const inMin = startMin + (late ? 10 + Math.floor(rand() * 9) : -6 + Math.floor(rand() * 9));
        const inAt = at(day, inMin, site.timezone);
        if (inAt > now) return; // hasn't started yet today
        const device = deviceOf[p.site];
        const mobile = p.first === "Sarah";
        const verify: Verify = p.verify === "card" && rand() < 0.2 ? "face" : p.verify;
        const punch = (type: "in" | "out", when: Date, minutesOfDay: number) => ({
          tenantId: tenant.id,
          employeeId: emps[i].id,
          deviceId: mobile ? null : device.id,
          devicePin: mobile ? null : String(101 + i),
          siteId: site.id,
          punchedAt: when,
          type,
          verifyMode: mobile ? null : verify,
          source: mobile ? ("mobile" as const) : ("terminal" as const),
          latitude: mobile ? "-33.873700" : null,
          longitude: mobile ? "151.209000" : null,
          accuracyM: mobile ? 12 : null,
          withinGeofence: mobile ? true : null,
          dedupeKey: `${mobile ? "mobile" : device.serialNumber}:${101 + i}:${day} ${minutesOfDay}:${type}`,
        });
        punchRows.push(punch("in", inAt, inMin));

        const outMin = endMin + Math.floor(rand() * 12);
        const outAt = at(day, outMin, site.timezone);
        const forgot = p.first === "Noah" && day === forgotDay;
        if (outAt <= now && !forgot) punchRows.push(punch("out", outAt, outMin));
      });
    }
    await tx.insert(s.shifts).values(shiftRows);
    // Insert in chunks to keep statements small.
    for (let i = 0; i < punchRows.length; i += 200) await tx.insert(s.punches).values(punchRows.slice(i, i + 200));

    // A couple of draft changes and one open shift for the roster screen.
    const nextMonday = addDays(today, (8 - new Date(`${today}T12:00:00Z`).getUTCDay()) % 7 || 7);
    await tx.insert(s.shifts).values({
      tenantId: tenant.id,
      siteId: parramatta.id,
      startsAt: at(nextMonday, 14 * 60, parramatta.timezone),
      endsAt: at(nextMonday, 22 * 60, parramatta.timezone),
      role: "Cleaner",
      status: "published",
    });
    // An evening open shift at Head Office later this week for staff there to claim (EW5).
    const claimDay = addDays(today, 2);
    await tx.insert(s.shifts).values({
      tenantId: tenant.id,
      siteId: hq.id,
      startsAt: at(claimDay, 14 * 60 + 30, hq.timezone),
      endsAt: at(claimDay, 22 * 60 + 30, hq.timezone),
      role: "Cleaner",
      status: "published",
    });
    // Staff enrolled on a terminal acknowledged the biometric notice at enrolment (S1). Sarah uses the app, so she hasn't.
    await tx.insert(s.consentRecords).values(
      emps
        .filter((_, i) => PEOPLE[i].first !== "Sarah")
        .map((e) => ({
          tenantId: tenant.id,
          employeeId: e.id,
          kind: "biometric" as const,
          noticeVersion: "2",
          decision: "accepted" as const,
          channel: "terminal",
          createdAt: new Date(`${PERIOD_ANCHOR}T09:00:00+11:00`),
        })),
    );
    await tx
      .update(s.employees)
      .set({ phone: "0412 345 678", address: "12 Park Street, Sydney NSW 2000", emergencyContact: "Minh Nguyen · Brother · 0498 765 432" })
      .where(eq(s.employees.id, emps[PEOPLE.findIndex((p) => p.first === "Sarah")].id));

    // Leave types (L5), demo balances (payroll isn't connected yet) and requests in every state.
    const [annual, personal, unpaid, lsl] = await tx
      .insert(s.leaveTypes)
      .values([
        { tenantId: tenant.id, name: "Annual leave", payrollCode: "ANNUAL", sortOrder: 1 },
        { tenantId: tenant.id, name: "Personal/carer's leave", payrollCode: "PERSONAL", sortOrder: 2 },
        { tenantId: tenant.id, name: "Unpaid leave", paid: false, tracksBalance: false, payrollCode: "UNPAID", sortOrder: 3 },
        { tenantId: tenant.id, name: "Long service leave", payrollCode: "LSL", sortOrder: 4 },
        { tenantId: tenant.id, name: "Compassionate leave", tracksBalance: false, payrollCode: "COMPASSIONATE", sortOrder: 5 },
      ])
      .returning();
    await tx.insert(s.leaveBalances).values(
      emps.flatMap((e) => [
        { tenantId: tenant.id, employeeId: e.id, leaveTypeId: annual.id, hours: (20 + Math.round(rand() * 900) / 10).toFixed(2), source: "demo", updatedAt: new Date(now.getTime() - 2 * 3600_000) },
        { tenantId: tenant.id, employeeId: e.id, leaveTypeId: personal.id, hours: (10 + Math.round(rand() * 500) / 10).toFixed(2), source: "demo", updatedAt: new Date(now.getTime() - 2 * 3600_000) },
        { tenantId: tenant.id, employeeId: e.id, leaveTypeId: lsl.id, hours: "0.00", source: "demo", updatedAt: new Date(now.getTime() - 2 * 3600_000) },
      ]),
    );
    const nextWeekday = (d: string) => {
      while ([0, 6].includes(weekday(d))) d = addDays(d, 1);
      return d;
    };
    const emp = (first: string) => emps[PEOPLE.findIndex((p) => p.first === first)];
    const liamStart = nextWeekday(addDays(today, 2));
    const liamEnd = nextWeekday(addDays(liamStart, 1));
    const avaDay = nextWeekday(addDays(today, 1));
    const sarahStart = nextWeekday(addDays(today, 14));
    const hoursOf = (start: string, end: string) => {
      let n = 0;
      for (let d = start; d <= end; d = addDays(d, 1)) if (![0, 6].includes(weekday(d))) n += 7.5;
      return n.toFixed(2);
    };
    const decided = { decidedBy: priya.id, decidedAt: new Date(now.getTime() - 26 * 3600_000) };
    await tx.insert(s.leaveRequests).values([
      { tenantId: tenant.id, employeeId: emp("Liam").id, leaveTypeId: annual.id, startDate: liamStart, endDate: liamEnd, hours: hoursOf(liamStart, liamEnd), note: "Family wedding" },
      { tenantId: tenant.id, employeeId: emp("Ava").id, leaveTypeId: personal.id, startDate: avaDay, endDate: avaDay, hours: "7.50", note: "Personal commitment" },
      { tenantId: tenant.id, employeeId: emp("Noah").id, leaveTypeId: unpaid.id, startDate: nextMonday, endDate: nextMonday, hours: "7.50", note: "University exam" },
      {
        tenantId: tenant.id,
        employeeId: emp("Sarah").id,
        leaveTypeId: annual.id,
        startDate: sarahStart,
        endDate: addDays(sarahStart, 1),
        hours: hoursOf(sarahStart, addDays(sarahStart, 1)),
        note: "Long weekend away",
        status: "approved" as const,
        ...decided,
        decisionComment: "Enjoy!",
      },
      {
        tenantId: tenant.id,
        employeeId: emp("Mia").id,
        leaveTypeId: personal.id,
        startDate: miaLeaveDay,
        endDate: miaLeaveDay,
        hours: "7.50",
        note: "Unwell",
        status: "approved" as const,
        ...decided,
      },
      {
        tenantId: tenant.id,
        employeeId: emp("Emma").id,
        leaveTypeId: annual.id,
        startDate: liamStart,
        endDate: liamStart,
        hours: "7.50",
        note: "Appointment",
        status: "declined" as const,
        ...decided,
        decisionComment: "Liam is already off that day. Could you take the following Monday?",
      },
    ]);

    // Notifications that match the seeded requests (what the live actions would have created), and two saved reports.
    const fmtRange = (a: string, b: string) => {
      const f = (d: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
      return a === b ? f(a) : `${f(a)} – ${f(b)}`;
    };
    const ago = (h: number) => new Date(now.getTime() - h * 3600_000);
    const staffIds = [asad.id, priya.id];
    await tx.insert(s.notifications).values([
      ...staffIds.flatMap((userId) => [
        {
          tenantId: tenant.id,
          userId,
          kind: "approval" as const,
          title: "Liam Nguyen requested leave",
          detail: `Annual leave · ${fmtRange(liamStart, liamEnd)} · Family wedding`,
          href: "/leave",
          createdAt: ago(20),
        },
        {
          tenantId: tenant.id,
          userId,
          kind: "approval" as const,
          title: "Ava Wilson requested leave",
          detail: `Personal/carer's leave · ${fmtRange(avaDay, avaDay)}`,
          href: "/leave",
          createdAt: ago(6),
        },
        {
          tenantId: tenant.id,
          userId,
          kind: "approval" as const,
          title: "Noah Williams requested leave",
          detail: `Unpaid leave · ${fmtRange(nextMonday, nextMonday)} · University exam`,
          href: "/leave",
          createdAt: ago(3),
        },
      ]),
      {
        tenantId: tenant.id,
        userId: asad.id,
        kind: "security" as const,
        title: "Terminal security event · Head Office · Front gate",
        detail: "Administrator menu opened on the terminal",
        href: "/devices",
        createdAt: ago(30),
      },
      {
        tenantId: tenant.id,
        userId: sarah.id,
        kind: "approval" as const,
        title: "Your leave was approved",
        detail: `${fmtRange(sarahStart, addDays(sarahStart, 1))} · “Enjoy!”`,
        href: "/me/leave",
        createdAt: ago(26),
      },
    ]);
    await tx.insert(s.reportSchedules).values([
      { tenantId: tenant.id, ownerId: priya.id, name: "Weekly hours · all sites", type: "timesheet" as const, frequency: "weekly:1", sendAt: "07:00", recipients: ["ops@acmecleaning.com.au"] },
      {
        tenantId: tenant.id,
        ownerId: priya.id,
        name: "Weak verification punches",
        type: "attendance" as const,
        filters: { verify: "weak" },
        frequency: "weekly:5",
        sendAt: "16:00",
        recipients: ["priya@acmecleaning.com.au"],
      },
    ]);

    // People → Documents (D7): standard categories and a few documents in different states.
    const cats = await tx
      .insert(s.documentCategories)
      .values(DEFAULT_CATEGORIES.map((name, i) => ({ tenantId: tenant.id, name, builtIn: true, sortOrder: i + 1 })))
      .returning();
    const cat = (name: string) => cats.find((c) => c.name === name)!.id;
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
    const docSeed = [
      { who: "Sarah", name: "Employment contract", category: "Employment", docType: "Employment contract", needsSignature: true },
      {
        who: "Sarah",
        name: "First aid certificate",
        category: "Qualifications",
        docType: "First aid certificate",
        number: "FA-220931",
        issuer: "St John Ambulance",
        expiryDate: addDays(today, 20),
        verification: "verified" as const,
      },
      { who: "Sarah", name: "Cleaning chemicals policy", category: "Employment", docType: "Policy acknowledgement", needsAck: true },
      { who: "Noah", name: "Student visa", category: "Working Rights", docType: "Visa", number: "VGN-5521", expiryDate: addDays(today, -3), verification: "pending" as const },
      { who: "Noah", name: "Police check", category: "Medical & Compliance", docType: "Police check", expiryDate: addDays(today, 300), confidential: true, employeeVisible: false },
    ];
    for (const d of docSeed) {
      const [f] = await tx.insert(s.files).values({ tenantId: tenant.id, kind: "document", mime: "application/pdf", size: pdf.length, data: pdf, createdBy: asad.id }).returning();
      const [doc] = await tx
        .insert(s.documents)
        .values({
          tenantId: tenant.id,
          employeeId: emp(d.who).id,
          categoryId: cat(d.category),
          name: d.name,
          docType: d.docType,
          number: d.number ?? null,
          issuer: d.issuer ?? null,
          expiryDate: d.expiryDate ?? null,
          verification: d.verification ?? "not_required",
          verifiedBy: d.verification === "verified" ? asad.id : null,
          verifiedAt: d.verification === "verified" ? new Date(now.getTime() - 5 * 86400_000) : null,
          needsSignature: d.needsSignature ?? false,
          needsAck: d.needsAck ?? false,
          confidential: d.confidential ?? false,
          employeeVisible: d.employeeVisible ?? true,
          createdBy: asad.id,
        })
        .returning();
      await tx.insert(s.documentVersions).values({
        tenantId: tenant.id,
        documentId: doc.id,
        version: 1,
        fileId: f.id,
        filename: `${d.name.toLowerCase().replace(/\W+/g, "-")}.pdf`,
        mime: "application/pdf",
        size: pdf.length,
        uploadedBy: asad.id,
      });
    }

    // Forms module (D7 part B): three starter forms, assigned so the demo has pending, overdue and completed forms.
    const [induction, inspection] = await tx
      .insert(s.formTemplates)
      .values([
        {
          tenantId: tenant.id,
          name: "Safety induction",
          category: "Safety",
          description: "Confirm you understand site safety before your first shift.",
          status: "active" as const,
          requiresApproval: true,
          createdBy: asad.id,
          fields: [
            { id: "ppe", type: "checkboxes" as const, label: "Which PPE do you have?", required: true, options: ["Gloves", "Safety glasses", "Hi-vis vest", "Steel-cap boots"] },
            { id: "chem", type: "yes_no" as const, label: "Have you read the chemical safety data sheets?", required: true },
            { id: "chemwhy", type: "long_text" as const, label: "What stopped you?", required: true, showIf: { fieldId: "chem", equals: "No" } },
            { id: "sign", type: "signature" as const, label: "Signature", required: true },
          ],
        },
        {
          tenantId: tenant.id,
          name: "Vehicle inspection",
          category: "Inspection",
          status: "active" as const,
          createdBy: asad.id,
          fields: [
            { id: "rego", type: "short_text" as const, label: "Vehicle registration", required: true },
            { id: "km", type: "number" as const, label: "Odometer (km)", required: true },
            { id: "tyres", type: "pass_fail" as const, label: "Tyres", required: true },
            { id: "lights", type: "pass_fail" as const, label: "Lights and indicators", required: true },
            { id: "notes", type: "long_text" as const, label: "Defects found", required: false },
          ],
        },
        {
          tenantId: tenant.id,
          name: "Incident report",
          category: "Incident & hazard",
          status: "active" as const,
          onDemand: true,
          requiresApproval: true,
          createdBy: asad.id,
          fields: [
            { id: "when", type: "date" as const, label: "Date of incident", required: true },
            { id: "what", type: "long_text" as const, label: "What happened?", required: true },
            { id: "injury", type: "yes_no" as const, label: "Was anyone injured?", required: true },
            { id: "where", type: "location" as const, label: "Location", required: false },
            { id: "photo", type: "photo" as const, label: "Photo", required: false },
          ],
        },
      ])
      .returning();
    const [inductionAll] = await tx
      .insert(s.formAssignments)
      .values([
        {
          tenantId: tenant.id,
          templateId: induction.id,
          target: { kind: "everyone" as const, values: [] },
          recurrence: "once" as const,
          startDate: addDays(today, -10),
          dueDays: 7,
          assignedBy: asad.id,
        },
        {
          tenantId: tenant.id,
          templateId: inspection.id,
          target: { kind: "people" as const, values: [emp("Sarah").id] },
          recurrence: "weekly" as const,
          startDate: addDays(today, -1),
          dueDays: 2,
          assignedBy: priya.id,
        },
      ])
      .returning();
    // Noah has already completed his induction.
    await tx.insert(s.formRequests).values({
      tenantId: tenant.id,
      templateId: induction.id,
      assignmentId: inductionAll.id,
      employeeId: emp("Noah").id,
      occurrence: addDays(today, -10),
      dueDate: addDays(today, -3),
      status: "submitted" as const,
      review: "approved" as const,
      answers: { ppe: ["Gloves", "Hi-vis vest"], chem: "Yes" },
      fieldsSnapshot: induction.fields,
      submittedAt: new Date(now.getTime() - 9 * 86400_000),
      reviewedBy: priya.id,
      reviewedAt: new Date(now.getTime() - 8 * 86400_000),
    });

    console.log(`Seeded ${shiftRows.length} shifts and ${punchRows.length} punches (today in Sydney: ${today}, midnight ${startOfToday(TZ).toISOString()}).`);
  });

  await pool.end();
  console.log(`Logins (password ${DEV_PASSWORD}):`);
  console.log("  super admin  owner@shiftnovi.dev");
  console.log("  admin        asad@acmecleaning.com.au");
  console.log("  manager      priya@acmecleaning.com.au");
  console.log("  employee     sarah.nguyen@acmecleaning.com.au");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
