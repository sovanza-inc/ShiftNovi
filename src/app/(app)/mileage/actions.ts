"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withTenant } from "@/db";
import { auditLog, mileageTrips } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { dollars } from "@/lib/expenses/rules";
import { decisionError, kmText, loadTrip } from "@/lib/mileage";
import { requireModule } from "@/lib/modules";
import { notify } from "@/lib/notifications";

type Decision = "approved" | "rejected" | "correction_requested";

/** Approve, reject or ask for changes on a trip that is waiting. Rejecting or asking for changes needs a reason. */
export async function decideTrip(tripId: string, decision: Decision, form: FormData) {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "mileage");
  const note = String(form.get("note") ?? "")
    .trim()
    .slice(0, 300);
  if (decisionError(decision, note)) redirect(`/mileage/${tripId}?error=note`);
  await withTenant(active.tenantId, async (tx) => {
    const trip = await loadTrip(tx, tripId);
    if (!trip) return;
    const t = trip.t;
    const [row] = await tx
      .update(mileageTrips)
      .set({ status: decision, decidedBy: user.id, decidedAt: new Date(), decisionNote: note || null, updatedAt: new Date() })
      .where(and(eq(mileageTrips.id, tripId), inArray(mileageTrips.status, ["submitted"])))
      .returning({ id: mileageTrips.id });
    if (!row) return;
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: `mileage.${decision}`,
      entity: "person",
      entityId: t.employeeId,
      meta: { tripId, km: kmText(t.tenthKm), amount: dollars(t.amountCents), note: note || undefined },
    });
    const title = decision === "approved" ? "Mileage approved" : decision === "rejected" ? "Mileage rejected" : "Changes needed on your mileage";
    await notify(
      tx,
      active.tenantId,
      { employeeIds: [t.employeeId] },
      { kind: "approval", title: `${title}: ${kmText(t.tenthKm)}`, detail: note || `${t.fromPlace} to ${t.toPlace}`, href: "/me/mileage" },
    );
  });
  revalidatePath("/mileage");
  revalidatePath("/me/mileage");
  redirect(`/mileage/${tripId}?decided=${decision}`);
}
