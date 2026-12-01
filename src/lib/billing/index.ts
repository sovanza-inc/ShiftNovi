import "server-only";
import { randomBytes } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import type { Tx } from "@/db";
import { auditLog, invoices, leaveTypes, memberships, subscriptions, tenants, users } from "@/db/schema";
import { queueMessage } from "@/lib/messaging";
import { gstOn, normaliseOrder, type Order, PLANS, quote, TRIAL_MONTHS } from "./plans";

export * from "./plans";

/** Card payments need Stripe keys (CREDENTIALS.local.md lists them as still needed). */
export const paymentsConnected = () => Boolean(process.env.STRIPE_SECRET_KEY);
/** Development only: a button that stands in for a successful card payment. Never in production. */
export const canSimulatePayment = () => process.env.NODE_ENV !== "production" && !paymentsConnected();

const addMonths = (d: Date, n: number) => {
  const out = new Date(d);
  out.setMonth(out.getMonth() + n);
  return out;
};
// Billing dates are Australian (Sydney) calendar dates, not UTC.
const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(d);

/** Default leave types every new workspace starts with (NES entitlements). Admins can edit them in Settings. */
const DEFAULT_LEAVE_TYPES = [
  { name: "Annual leave", payrollCode: "ANNUAL", sortOrder: 1 },
  { name: "Personal/carer's leave", payrollCode: "PERSONAL", sortOrder: 2 },
  { name: "Unpaid leave", paid: false, tracksBalance: false, payrollCode: "UNPAID", sortOrder: 3 },
  { name: "Long service leave", payrollCode: "LSL", sortOrder: 4 },
  { name: "Compassionate leave", tracksBalance: false, payrollCode: "COMPASSIONATE", sortOrder: 5 },
];

/** The subscription of a workspace, if it signed up through the plans flow. */
export async function subscriptionOf(tx: Tx, tenantId: string) {
  const [s] = await tx.select().from(subscriptions).where(eq(subscriptions.tenantId, tenantId));
  return s ?? null;
}

export const orderOf = (s: typeof subscriptions.$inferSelect): Order =>
  normaliseOrder({
    plan: s.planCode as Order["plan"],
    cycle: s.cycle,
    people: s.seats,
    payroll: s.payrollAddon,
    nfcCards: s.nfcCards,
    device: (s.deviceModel ?? undefined) as Order["device"],
    devices: s.devices,
  });

/**
 * Checkout (W2A1–A3). A new sign-up gets a workspace with them as admin; a workspace still awaiting payment has its order replaced.
 * Mobile Apps starts a free trial straight away; the other plans wait for payment.
 */
export async function placeOrder(tx: Tx, userId: string, firstName: string, input: Order, existingTenantId?: string) {
  const order = normaliseOrder(input);
  const trial = PLANS[order.plan].trial;
  const values = {
    planCode: order.plan,
    cycle: order.cycle,
    seats: order.people,
    payrollAddon: order.payroll,
    nfcCards: order.nfcCards ?? 0,
    deviceModel: order.device ?? null,
    devices: order.devices ?? 0,
    status: trial ? ("trialing" as const) : ("pending_payment" as const),
    trialEndsAt: trial ? addMonths(new Date(), TRIAL_MONTHS) : null,
  };

  let tenantId = existingTenantId;
  if (tenantId) {
    await tx.update(subscriptions).set(values).where(eq(subscriptions.tenantId, tenantId));
  } else {
    const [t] = await tx
      .insert(tenants)
      .values({ name: `${firstName}'s workspace`, slug: `ws-${randomBytes(5).toString("hex")}` })
      .returning({ id: tenants.id });
    tenantId = t.id;
    await tx.insert(memberships).values({ tenantId, userId, role: "admin" });
    await tx.insert(subscriptions).values({ tenantId, ...values });
    await tx.insert(leaveTypes).values(DEFAULT_LEAVE_TYPES.map((l) => ({ tenantId: tenantId!, ...l })));
  }
  // Navigation and entitlements read the plan from the tenant.
  await tx.update(tenants).set({ planCode: order.plan, payrollAddon: order.payroll }).where(eq(tenants.id, tenantId));
  await tx
    .insert(auditLog)
    .values({ tenantId, actorUserId: userId, action: existingTenantId ? "billing.order_change" : "billing.signup", entity: "subscription", entityId: tenantId, meta: { ...order } });
  return { tenantId, trial };
}

/**
 * Payment succeeded: activate the subscription, issue a paid tax invoice and email it to the billing contact (W6a).
 * Called by the Stripe webhook once connected; in development by the "simulate payment" button.
 */
export async function recordPayment(tx: Tx, tenantId: string, userId: string) {
  const sub = await subscriptionOf(tx, tenantId);
  if (!sub || sub.status !== "pending_payment") return null;
  const q = quote(orderOf(sub));
  const now = new Date();
  const periodEnd = addMonths(now, sub.cycle === "annual" ? 12 : 1);
  const [t] = await tx.select().from(tenants).where(eq(tenants.id, tenantId));
  const [u] = await tx.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, userId));

  const subtotal = q.lines.reduce((s, l) => s + l.amountCents, 0) - q.discountCents;
  const gst = gstOn(subtotal);
  const { rows } = await tx.execute<{ n: string }>(sql`select nextval('invoice_number_seq')::text as n`);
  const [inv] = await tx
    .insert(invoices)
    .values({
      tenantId,
      number: `SN-${rows[0].n.padStart(6, "0")}`,
      status: "paid",
      issuedAt: now,
      paidAt: now,
      periodStart: ymd(now),
      periodEnd: ymd(new Date(periodEnd.getTime() - 86400_000)),
      lines: q.lines.map(({ description, quantity, unitCents, amountCents }) => ({ description, quantity, unitCents, amountCents })),
      discountCents: q.discountCents,
      subtotalCents: subtotal,
      gstCents: gst,
      totalCents: subtotal + gst,
      billTo: { name: t.name, email: u.email, abn: t.abn, address: t.address },
    })
    .returning();
  await tx.update(subscriptions).set({ status: "active", currentPeriodEnd: periodEnd }).where(eq(subscriptions.tenantId, tenantId));
  await queueMessage(tx, {
    channel: "email",
    to: u.email,
    subject: `ShiftNovi tax invoice ${inv.number}`,
    body: `Hi ${u.name.split(" ")[0]}, thanks for your payment. Your tax invoice ${inv.number} for $${(inv.totalCents / 100).toFixed(2)} AUD (incl. GST) is attached and always available under Billing in ShiftNovi.`,
    purpose: "invoice",
    userId,
    tenantId,
  });
  await tx.insert(auditLog).values({ tenantId, actorUserId: userId, action: "billing.payment", entity: "invoice", entityId: inv.id, meta: { number: inv.number, totalCents: inv.totalCents } });
  return inv;
}

export function listInvoices(tx: Tx, tenantId: string) {
  return tx.select().from(invoices).where(eq(invoices.tenantId, tenantId)).orderBy(desc(invoices.issuedAt));
}
