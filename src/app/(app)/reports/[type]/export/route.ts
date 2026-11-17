import { auditLog } from "@/db/schema";
import { withTenant } from "@/db";
import { isReportType, runReport, toCsv } from "@/lib/reports";
import { requireRole } from "@/lib/auth/session";

/** P2 "Export CSV": the same report as on screen, as a file Excel opens directly. */
export async function GET(req: Request, { params }: { params: Promise<{ type: string }> }) {
  const { user, active } = await requireRole("manager");
  const { type } = await params;
  if (!isReportType(type)) return new Response("Unknown report", { status: 404 });
  const sp = new URL(req.url).searchParams;
  const filters = { period: sp.get("period") ?? undefined, site: sp.get("site") ?? undefined, employee: sp.get("employee") ?? undefined, verify: sp.get("verify") ?? undefined };
  const report = await withTenant(active.tenantId, async (tx) => {
    const r = await runReport(tx, active.tenantId, type, filters);
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "report.export", entity: "report", entityId: type, meta: { ...filters, rows: r.rows.length } });
    return r;
  });
  return new Response(toCsv(report), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="shiftnovi-${type}-${report.periodStart}.csv"`,
      "cache-control": "no-store",
    },
  });
}
