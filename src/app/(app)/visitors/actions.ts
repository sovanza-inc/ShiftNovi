"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, visitors } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { requireModule } from "@/lib/modules";
import { notify } from "@/lib/notifications";
import { parseVisitor } from "@/lib/visitors";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/** Pre-register an expected visitor. */
export async function addVisitor(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "visitors");
  const parsed = parseVisitor(
    { name: str(form, "name"), company: str(form, "company"), phone: str(form, "phone"), purpose: str(form, "purpose"), expectedDate: str(form, "expectedDate"), hostId: str(form, "hostId"), siteId: str(form, "siteId") },
    ymdIn(new Date()),
  );
  if ("errors" in parsed) return { error: Object.values(parsed.errors)[0] };
  const v = parsed.value;
  await withTenant(active.tenantId, async (tx) => {
    const [row] = await tx.insert(visitors).values({ tenantId: active.tenantId, ...v, createdBy: user.id }).returning({ id: visitors.id });
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "visitor.expected", entity: "tenant", entityId: active.tenantId, meta: { visitorId: row.id, name: v.name, date: v.expectedDate } });
    if (v.hostId) await notify(tx, active.tenantId, { employeeIds: [v.hostId] }, { kind: "account", title: `Visitor expected: ${v.name}`, detail: `${v.expectedDate} · ${v.purpose}`, href: "/visitors", exceptUserId: user.id });
  });
  revalidatePath("/visitors");
  return { ok: `${v.name} is registered.` };
}

type Move = "check_in" | "check_out" | "cancel";
const NEXT = {
  check_in: { from: "expected", to: "checked_in", action: "visitor.checked_in" },
  check_out: { from: "checked_in", to: "checked_out", action: "visitor.checked_out" },
  cancel: { from: "expected", to: "cancelled", action: "visitor.cancelled" },
} as const;

/** Check a visitor in or out, or cancel the visit. Only a valid move from the current state takes effect. */
export async function moveVisitor(id: string, move: Move) {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "visitors");
  const n = NEXT[move];
  if (!n || !/^[0-9a-f-]{36}$/.test(id)) return;
  const now = new Date();
  await withTenant(active.tenantId, async (tx) => {
    const [v] = await tx
      .update(visitors)
      .set({ status: n.to, ...(move === "check_in" ? { checkedInAt: now } : move === "check_out" ? { checkedOutAt: now } : {}) })
      .where(and(eq(visitors.id, id), eq(visitors.status, n.from)))
      .returning();
    if (!v) return;
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: n.action, entity: "tenant", entityId: active.tenantId, meta: { visitorId: id, name: v.name } });
    if (move === "check_in" && v.hostId) await notify(tx, active.tenantId, { employeeIds: [v.hostId] }, { kind: "account", title: `${v.name} has arrived`, detail: v.purpose, href: "/visitors", exceptUserId: user.id });
  });
  revalidatePath("/visitors");
}
