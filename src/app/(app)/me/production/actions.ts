"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, productionActivities, productionAttachments, productionRecords } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { storeDocumentFile } from "@/lib/documents";
import { requireModule } from "@/lib/modules";
import { notify } from "@/lib/notifications";
import { myEmployee } from "@/lib/people/employee";
import { earningsCents, isDuplicateRecord, MAX_PHOTOS, parseRecord, qtyText } from "@/lib/production/rules";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/** Submit completed work for a manager to approve. The activity's rate today is kept on the record. */
export async function submitRecord(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "production");
  const parsed = parseRecord(
    { activityId: str(form, "activityId"), date: str(form, "date"), quantity: str(form, "quantity"), jobRef: str(form, "jobRef"), note: str(form, "note") },
    ymdIn(new Date()),
  );
  if ("errors" in parsed) return { error: Object.values(parsed.errors)[0] };
  const v = parsed.value;
  const photos = form.getAll("photo").filter((f): f is File => f instanceof File && f.size > 0);
  if (photos.length > MAX_PHOTOS) return { error: `Attach up to ${MAX_PHOTOS} files.` };

  return withTenant(active.tenantId, async (tx): Promise<ActionFormState> => {
    const me = await myEmployee(tx, user.id);
    if (!me) return { error: "Your login isn't linked to an employee record yet." };
    const [act] = await tx.select().from(productionActivities).where(eq(productionActivities.id, v.activityId));
    if (!act || !act.active) return { error: "That activity isn't available any more." };
    const rate = act.rateCents === null ? null : Number(act.rateCents);
    const earlier = await tx
      .select({
        employeeId: productionRecords.employeeId,
        activityId: productionRecords.activityId,
        date: productionRecords.workDate,
        hundredths: productionRecords.quantityHundredths,
        jobRef: productionRecords.jobRef,
        status: productionRecords.status,
      })
      .from(productionRecords)
      .where(and(eq(productionRecords.employeeId, me.e.id), eq(productionRecords.workDate, v.date)));
    if (
      isDuplicateRecord(
        { employeeId: me.e.id, activityId: v.activityId, date: v.date, hundredths: v.hundredths, jobRef: v.jobRef },
        earlier.map((e) => ({ ...e, jobRef: e.jobRef ?? "" })),
      )
    )
      return { error: "You've already submitted this record." };

    const stored = [];
    for (const f of photos) {
      const s = await storeDocumentFile(tx, active.tenantId, user.id, f);
      if ("error" in s) return { error: `${f.name}: ${s.error}` };
      stored.push(s);
    }
    const amountCents = earningsCents(v.hundredths, rate);
    const [rec] = await tx
      .insert(productionRecords)
      .values({
        tenantId: active.tenantId,
        employeeId: me.e.id,
        activityId: v.activityId,
        workDate: v.date,
        quantityHundredths: v.hundredths,
        jobRef: v.jobRef || null,
        note: v.note || null,
        rateCents: rate === null ? null : String(rate),
        amountCents,
      })
      .returning({ id: productionRecords.id });
    if (stored.length) await tx.insert(productionAttachments).values(stored.map((s) => ({ tenantId: active.tenantId, recordId: rec.id, fileId: s.fileId, name: s.filename })));
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: "production.submit",
      entity: "person",
      entityId: me.e.id,
      meta: { recordId: rec.id, activity: act.name, quantity: qtyText(v.hundredths), files: stored.length },
    });
    await notify(
      tx,
      active.tenantId,
      { roles: ["manager", "admin"] },
      {
        kind: "approval",
        title: `Production from ${me.e.firstName} ${me.e.lastName}`,
        detail: `${qtyText(v.hundredths)} ${act.unit} · ${act.name}`,
        href: `/production/${rec.id}`,
        exceptUserId: user.id,
      },
    );
    revalidatePath("/me/production");
    revalidatePath("/production");
    return { ok: `${qtyText(v.hundredths)} ${act.unit} submitted.` };
  });
}

/** Take back a record that hasn't been decided yet. */
export async function withdrawRecord(recordId: string) {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "production");
  await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return;
    const [row] = await tx
      .update(productionRecords)
      .set({ status: "withdrawn", updatedAt: new Date() })
      .where(and(eq(productionRecords.id, recordId), eq(productionRecords.employeeId, me.e.id), eq(productionRecords.status, "submitted")))
      .returning({ id: productionRecords.id });
    if (row) await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "production.withdraw", entity: "person", entityId: me.e.id, meta: { recordId } });
  });
  revalidatePath("/me/production");
  revalidatePath("/production");
}
