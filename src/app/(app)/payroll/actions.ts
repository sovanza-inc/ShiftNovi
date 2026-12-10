"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { createPayrollExport, markExportPaid, voidExport } from "@/lib/payroll/run";

/** Export the approved payroll data for a pay period. Records that go out are marked so they can't go out again. */
export async function exportPayroll(form: FormData) {
  const { user, active } = await requireRole("admin");
  const period = String(form.get("period") ?? "");
  const start = /^\d{4}-\d{2}-\d{2}$/.test(period) ? period : undefined;
  const result = await withTenant(active.tenantId, (tx) => createPayrollExport(tx, active.tenantId, user.id, start));
  revalidatePath("/payroll");
  const q = new URLSearchParams(start ? { period: start } : {});
  if ("error" in result) {
    q.set("error", result.error);
    redirect(`/payroll?${q}`);
  }
  q.set("exported", result.id);
  redirect(`/payroll?${q}`);
}

const isId = (v: string) => /^[0-9a-f-]{36}$/.test(v);

/** Payroll has processed this export. It can't be changed or voided afterwards. */
export async function markPaid(id: string) {
  const { user, active } = await requireRole("admin");
  if (!isId(id)) return;
  await withTenant(active.tenantId, (tx) => markExportPaid(tx, active.tenantId, user.id, id));
  revalidatePath("/payroll");
}

/** Cancel an export that was wrong or not used. What it contained becomes available to export again. */
export async function voidPayrollExport(id: string) {
  const { user, active } = await requireRole("admin");
  if (!isId(id)) return;
  await withTenant(active.tenantId, (tx) => voidExport(tx, active.tenantId, user.id, id));
  revalidatePath("/payroll");
}
