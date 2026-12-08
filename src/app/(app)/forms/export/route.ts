import { eq } from "drizzle-orm";
import { withTenant } from "@/db";
import { auditLog, formTemplates } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { listRequests, STATUS_LABEL } from "@/lib/forms";
import { submissionsTable } from "@/lib/forms/export";
import { fmtDay } from "@/lib/format";
import { requireModule } from "@/lib/modules";
import { toCsv } from "@/lib/reports";
import { toPdf, toXlsx } from "@/lib/reports/export";

const FORMATS = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
} as const;

/** Every submission of one form with its answers, as CSV (default), Excel or PDF: `/forms/export?template=<id>&format=`. */
export async function GET(req: Request) {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "forms");
  const sp = new URL(req.url).searchParams;
  const templateId = sp.get("template") ?? "";
  const format = (sp.get("format") ?? "csv") as keyof typeof FORMATS;
  if (!/^[0-9a-f-]{36}$/.test(templateId)) return new Response("Choose a form", { status: 400 });
  if (!(format in FORMATS)) return new Response("Unknown format", { status: 400 });

  const out = await withTenant(active.tenantId, async (tx) => {
    const [t] = await tx.select().from(formTemplates).where(eq(formTemplates.id, templateId));
    if (!t) return null;
    const today = ymdIn(new Date());
    const requests = (await listRequests(tx, today, { templateId })).filter((r) => r.status !== "cancelled");
    const table = submissionsTable(
      t.fields,
      requests.map((r) => ({
        person: r.person,
        assigned: fmtDay(r.occurrence),
        due: r.dueDate ? fmtDay(r.dueDate) : "—",
        status: STATUS_LABEL[r.status],
        submitted: r.submittedAt ? fmtDay(ymdIn(r.submittedAt)) : "—",
        reviewNote: r.reviewNote,
        answers: r.answers,
        fieldsSnapshot: r.fieldsSnapshot,
      })),
    );
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "forms.export", entity: "form", entityId: t.id, meta: { format, rows: table.rows.length } });
    return { t, ...table };
  });
  if (!out) return new Response("Form not found", { status: 404 });

  const subtitle = `${out.rows.length} submission${out.rows.length === 1 ? "" : "s"} · version ${out.t.version}`;
  const body =
    format === "csv"
      ? toCsv({ title: out.t.name, periodLabel: "", periodStart: "", columns: out.columns, rows: out.rows })
      : format === "xlsx"
        ? toXlsx({ title: out.t.name, subtitle, columns: out.columns, rows: out.rows })
        : toPdf({ title: out.t.name, subtitle, columns: out.columns, rows: out.rows });
  const slug =
    out.t.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "form";
  return new Response(new Uint8Array(typeof body === "string" ? Buffer.from(body, "utf8") : body), {
    headers: { "content-type": FORMATS[format], "content-disposition": `attachment; filename="shiftnovi-form-${slug}.${format}"`, "cache-control": "no-store" },
  });
}
