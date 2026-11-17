import "server-only";
import { and, count, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { Tx } from "@/db";
import { employees, memberships, notifications } from "@/db/schema";

type Kind = (typeof notifications.kind.enumValues)[number];

/** N2 rows: every event someone can be notified about, and who it's relevant to. */
export const EVENTS = [
  { key: "roster", label: "Roster published or changed", kind: "roster", roles: ["employee", "manager", "admin"] },
  { key: "leave", label: "Leave requests and decisions", kind: "approval", roles: ["employee", "manager", "admin"] },
  { key: "claims", label: "Open-shift claims and decisions", kind: "approval", roles: ["employee", "manager", "admin"] },
  { key: "timesheets", label: "Timesheets need approval", kind: "approval", roles: ["manager", "admin"] },
  { key: "terminal", label: "Terminal offline or back online", kind: "device", roles: ["manager", "admin"] },
  { key: "security", label: "Terminal security events", kind: "security", roles: ["admin"] },
  { key: "unknown", label: "Unknown device attempts", kind: "device", roles: ["admin"] },
  { key: "payroll", label: "Payroll export results", kind: "payroll", roles: ["admin"] },
  { key: "billing", label: "Billing and payment issues", kind: "billing", roles: ["admin"] },
  { key: "reports", label: "Scheduled report delivered", kind: "report", roles: ["manager", "admin"] },
] as const satisfies readonly { key: string; label: string; kind: Kind; roles: readonly string[] }[];
export type EventKey = (typeof EVENTS)[number]["key"];

type Target = { roles: ("admin" | "manager" | "employee")[] } | { userIds: string[] } | { employeeIds: string[] };

/**
 * Record an in-app notification for each recipient, inside the caller's transaction so it commits with the change.
 * Email and push delivery read the recipient's preferences once a provider is connected.
 */
export async function notify(tx: Tx, tenantId: string, to: Target, n: { kind: Kind; title: string; detail?: string; href?: string; exceptUserId?: string }) {
  let userIds: string[] = [];
  if ("roles" in to) {
    const rows = await tx.select({ id: memberships.userId }).from(memberships).where(inArray(memberships.role, to.roles));
    userIds = rows.map((r) => r.id);
  } else if ("employeeIds" in to) {
    if (!to.employeeIds.length) return;
    const rows = await tx
      .select({ id: employees.userId })
      .from(employees)
      .where(and(inArray(employees.id, to.employeeIds), isNotNull(employees.userId)));
    userIds = rows.map((r) => r.id!);
  } else userIds = to.userIds;
  userIds = [...new Set(userIds)].filter((id) => id !== n.exceptUserId);
  if (!userIds.length) return;
  await tx.insert(notifications).values(userIds.map((userId) => ({ tenantId, userId, kind: n.kind, title: n.title, detail: n.detail ?? null, href: n.href ?? null })));
}

export async function unreadCount(tx: Tx, userId: string) {
  const [{ n }] = await tx
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return n;
}
