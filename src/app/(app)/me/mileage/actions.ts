"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, mileageAttachments, mileageTrips } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { storeDocumentFile } from "@/lib/documents";
import { dollars } from "@/lib/expenses/rules";
import { isDuplicateTrip, kmText, MAX_PHOTOS, mileageSettings, parseTrip, reimbursementCents } from "@/lib/mileage";
import { requireModule } from "@/lib/modules";
import { notify } from "@/lib/notifications";
import { myEmployee } from "@/lib/people/employee";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/** Submit a trip for a manager to approve. The rate in force today is stored with the trip. */
export async function submitTrip(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "mileage");
  const parsed = parseTrip(
    {
      date: str(form, "date"),
      fromPlace: str(form, "fromPlace"),
      toPlace: str(form, "toPlace"),
      purpose: str(form, "purpose"),
      vehicleType: str(form, "vehicleType"),
      registration: str(form, "registration"),
      km: str(form, "km"),
      odoStart: str(form, "odoStart"),
      odoEnd: str(form, "odoEnd"),
    },
    ymdIn(new Date()),
  );
  if ("errors" in parsed) return { error: Object.values(parsed.errors)[0] };
  const v = parsed.value;
  const photos = form.getAll("photo").filter((f): f is File => f instanceof File && f.size > 0);
  if (photos.length > MAX_PHOTOS) return { error: `Attach up to ${MAX_PHOTOS} photos.` };

  return withTenant(active.tenantId, async (tx): Promise<ActionFormState> => {
    const me = await myEmployee(tx, user.id);
    if (!me) return { error: "Your login isn't linked to an employee record yet." };
    const settings = await mileageSettings(tx, active.tenantId);
    if (settings.photoRequired && photos.length === 0) return { error: "Attach a photo of the odometer. Your workspace requires one." };
    const earlier = await tx
      .select({
        employeeId: mileageTrips.employeeId,
        date: mileageTrips.tripDate,
        tenthKm: mileageTrips.tenthKm,
        fromPlace: mileageTrips.fromPlace,
        toPlace: mileageTrips.toPlace,
        status: mileageTrips.status,
      })
      .from(mileageTrips)
      .where(and(eq(mileageTrips.employeeId, me.e.id), eq(mileageTrips.tripDate, v.date)));
    if (isDuplicateTrip({ employeeId: me.e.id, date: v.date, tenthKm: v.tenthKm, fromPlace: v.fromPlace, toPlace: v.toPlace }, earlier)) return { error: "You've already submitted this trip." };

    const stored = [];
    for (const f of photos) {
      const s = await storeDocumentFile(tx, active.tenantId, user.id, f);
      if ("error" in s) return { error: `${f.name}: ${s.error}` };
      stored.push(s);
    }
    const amountCents = reimbursementCents(v.tenthKm, settings.ratePerKm, v.vehicleType);
    const [trip] = await tx
      .insert(mileageTrips)
      .values({
        tenantId: active.tenantId,
        employeeId: me.e.id,
        tripDate: v.date,
        fromPlace: v.fromPlace,
        toPlace: v.toPlace,
        purpose: v.purpose,
        vehicleType: v.vehicleType,
        registration: v.registration || null,
        tenthKm: v.tenthKm,
        odoStart: v.odoStart,
        odoEnd: v.odoEnd,
        rateCents: String(settings.ratePerKm),
        amountCents,
      })
      .returning({ id: mileageTrips.id });
    if (stored.length) await tx.insert(mileageAttachments).values(stored.map((s) => ({ tenantId: active.tenantId, tripId: trip.id, fileId: s.fileId, name: s.filename })));
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: "mileage.submit",
      entity: "person",
      entityId: me.e.id,
      meta: { tripId: trip.id, km: kmText(v.tenthKm), amount: dollars(amountCents), photos: stored.length },
    });
    await notify(
      tx,
      active.tenantId,
      { roles: ["manager", "admin"] },
      {
        kind: "approval",
        title: `Mileage trip from ${me.e.firstName} ${me.e.lastName}`,
        detail: `${kmText(v.tenthKm)} · ${v.fromPlace} to ${v.toPlace}`,
        href: `/mileage/${trip.id}`,
        exceptUserId: user.id,
      },
    );
    revalidatePath("/me/mileage");
    revalidatePath("/mileage");
    return { ok: `Trip of ${kmText(v.tenthKm)} submitted.` };
  });
}

/** Take back a trip that hasn't been approved or rejected yet. */
export async function withdrawTrip(tripId: string) {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "mileage");
  await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return;
    const [row] = await tx
      .update(mileageTrips)
      .set({ status: "withdrawn", updatedAt: new Date() })
      .where(and(eq(mileageTrips.id, tripId), eq(mileageTrips.employeeId, me.e.id), inArray(mileageTrips.status, ["submitted", "correction_requested"])))
      .returning({ id: mileageTrips.id });
    if (row) await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "mileage.withdraw", entity: "person", entityId: me.e.id, meta: { tripId } });
  });
  revalidatePath("/me/mileage");
  revalidatePath("/mileage");
}
