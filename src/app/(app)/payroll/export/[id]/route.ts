import { eq } from "drizzle-orm";
import { withTenant } from "@/db";
import { payrollExports } from "@/db/schema";
import { getContext } from "@/lib/auth/session";

/** Download an earlier payroll export as CSV. Admins only. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { active } = await getContext();
  const { id } = await params;
  if (!active || active.role !== "admin" || !/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const row = await withTenant(active.tenantId, async (tx) => (await tx.select({ csv: payrollExports.csv, label: payrollExports.periodLabel }).from(payrollExports).where(eq(payrollExports.id, id)))[0]);
  if (!row) return new Response("Not found", { status: 404 });
  const name = `payroll-${row.label.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "")}.csv`;
  return new Response(row.csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
}
