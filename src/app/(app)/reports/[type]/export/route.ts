import { withTenant } from "@/db";
import { auditLog } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { requireModule } from "@/lib/modules";
import { isModuleReport, isReportType, MODULE_REPORTS, runReport, toCsv } from "@/lib/reports";
import { toPdf, toXlsx } from "@/lib/reports/export";

const FORMATS = {
  csv: { mime: "text/csv; charset=utf-8" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  pdf: { mime: "application/pdf" },
} as const;

/** P2 export: the same report as on screen, as CSV, Excel or PDF (`?format=`; CSV by default). */
export async function GET(req: Request, { params }: { params: Promise<{ type: string }> }) {
  const { user, active } = await requireRole("manager");
  const { type } = await params;
  if (!isReportType(type)) return new Response("Unknown report", { status: 404 });
  if (isModuleReport(type)) await requireModule(active.tenantId, MODULE_REPORTS[type].module);
  const sp = new URL(req.url).searchParams;
  const format = (sp.get("format") ?? "csv") as keyof typeof FORMATS;
  if (!(format in FORMATS)) return new Response("Unknown format", { status: 400 });
  const filters = {
    period: sp.get("period") ?? undefined,
    site: sp.get("site") ?? undefined,
    employee: sp.get("employee") ?? undefined,
    verify: sp.get("verify") ?? undefined,
    docStatus: sp.get("docStatus") ?? undefined,
    category: sp.get("category") ?? undefined,
  };
  const report = await withTenant(active.tenantId, async (tx) => {
    const r = await runReport(tx, active.tenantId, type, filters, { role: active.role });
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "report.export", entity: "report", entityId: type, meta: { ...filters, format, rows: r.rows.length } });
    return r;
  });
  const table = {
    title: `${report.title} report`,
    subtitle: `${report.periodLabel} · ${report.rows.length} row${report.rows.length === 1 ? "" : "s"}`,
    columns: report.columns,
    rows: report.rows,
    totals: report.totals,
    note: report.note,
  };
  const body = format === "csv" ? toCsv(report) : format === "xlsx" ? toXlsx(table) : toPdf(table);
  return new Response(new Uint8Array(typeof body === "string" ? Buffer.from(body, "utf8") : body), {
    headers: {
      "content-type": FORMATS[format].mime,
      "content-disposition": `attachment; filename="shiftnovi-${type}-${report.periodStart}.${format}"`,
      "cache-control": "no-store",
    },
  });
}
