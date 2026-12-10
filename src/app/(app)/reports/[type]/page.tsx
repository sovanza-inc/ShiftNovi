import { Download, FileSpreadsheet, FileText, SearchX } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink, buttonClass, Card, cn, EmptyState, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { requireModule } from "@/lib/modules";
import { DOC_STATUS_FILTERS, MODULE_REPORTS, SCHEDULABLE, isModuleReport, isReportType, type ReportFilters, reportPickers, runReport } from "@/lib/reports";
import { requireRole } from "@/lib/auth/session";

export const metadata = { title: "Report" };

// Thousands separators on screen; the CSV keeps plain numbers for spreadsheets.
const show = (v: string | number) => (typeof v === "number" && Math.abs(v) >= 1000 ? new Intl.NumberFormat("en-AU").format(v) : v);
const select = "h-10 w-full rounded-md border border-line bg-white px-3 text-xs text-ink outline-none focus:border-primary";

/** Figma P2: a report with filters, totals and CSV export. */
export default async function ReportPage({ params, searchParams }: PageProps<"/reports/[type]">) {
  const { active } = await requireRole("manager");
  const [{ type }, sp] = await Promise.all([params, searchParams]);
  if (!isReportType(type)) notFound();
  if (isModuleReport(type)) await requireModule(active.tenantId, MODULE_REPORTS[type].module);
  const f: ReportFilters = Object.fromEntries(
    (["period", "site", "employee", "verify", "docStatus", "category"] as const).flatMap((k) => (typeof sp[k] === "string" && sp[k] ? [[k, sp[k] as string]] : [])),
  );
  const [r, pick] = await withTenant(active.tenantId, async (tx) => [await runReport(tx, active.tenantId, type, f, { role: active.role }), await reportPickers(tx, active.tenantId)] as const);
  const q = new URLSearchParams({ ...f, period: r.periodStart }).toString();
  const generated = new Intl.DateTimeFormat("en-AU", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Australia/Sydney" }).format(new Date());

  return (
    <>
      <BackLink href="/reports">Reports</BackLink>
      <PageHeader
        title={`${r.title} report`}
        meta={`${r.periodLabel} · Generated at ${generated} · ${r.rows.length} row${r.rows.length === 1 ? "" : "s"}`}
        actions={
          <>
            {SCHEDULABLE.includes(type) && (
              <Link
                href={`/reports/schedule?type=${type}&${new URLSearchParams(Object.fromEntries(Object.entries(f).filter(([k]) => k !== "period" && k !== "employee"))).toString()}`}
                className={buttonClass.secondary}
              >
                Schedule report
              </Link>
            )}
            <a href={`/reports/${type}/export?${q}&format=pdf`} className={buttonClass.secondary} download>
              <FileText className="size-4" /> PDF
            </a>
            <a href={`/reports/${type}/export?${q}&format=xlsx`} className={buttonClass.secondary} download>
              <FileSpreadsheet className="size-4" /> Excel
            </a>
            <a href={`/reports/${type}/export?${q}`} className={buttonClass.primary} download>
              <Download className="size-4" /> Export CSV
            </a>
          </>
        }
      />
      <Card className="mb-5 p-5">
        {type === "documents" ? (
          <form className="grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_auto]">
            <label className="grid gap-1.5 text-xs text-ink">
              Status
              <select name="docStatus" defaultValue={f.docStatus ?? ""} className={select}>
                <option value="">All documents</option>
                {DOC_STATUS_FILTERS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-xs text-ink">
              Category
              <select name="category" defaultValue={f.category ?? ""} className={select}>
                <option value="">All categories</option>
                {pick.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <button className={cn(buttonClass.secondary, "h-10")}>Apply</button>
          </form>
        ) : (
          <form className="grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_1.2fr_auto]">
            <label className="grid gap-1.5 text-xs text-ink">
              Pay period
              <select name="period" defaultValue={r.periodStart} className={select}>
                {pick.periods.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-xs text-ink">
              Site
              <select name="site" defaultValue={f.site ?? ""} className={select}>
                <option value="">All sites</option>
                {pick.sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            {type === "attendance" ? (
              <label className="grid gap-1.5 text-xs text-ink">
                Verification
                <select name="verify" defaultValue={f.verify ?? ""} className={select}>
                  <option value="">All methods</option>
                  <option value="biometric">Face or fingerprint</option>
                  <option value="weak">Card or password (weak)</option>
                  <option value="location">Browser or app location</option>
                  <option value="manual">Manager edits</option>
                </select>
              </label>
            ) : (
              <span className="hidden xl:block" />
            )}
            {type !== "labour" ? (
              <label className="grid gap-1.5 text-xs text-ink">
                Employee
                <select name="employee" defaultValue={f.employee ?? ""} className={select}>
                  <option value="">All employees</option>
                  {pick.staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <span className="hidden xl:block" />
            )}
            <button className={cn(buttonClass.secondary, "h-10")}>Apply</button>
          </form>
        )}
      </Card>

      <Card className="overflow-hidden">
        {r.rows.length === 0 ? (
          <EmptyState
            icon={<SearchX className="size-5" />}
            title="No results for these filters"
            detail={type === "documents" ? "Try another status or category." : "Try another pay period, site or employee."}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead>
                <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                  {r.columns.map((c) => (
                    <th key={c.key} className={cn("h-10 px-4 font-medium", c.numeric && "text-right")}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {r.rows.map((row, i) => (
                  <tr key={i} className="border-b border-line-soft">
                    {r.columns.map((c, j) => (
                      <td
                        key={c.key}
                        className={cn(
                          "h-11 px-4",
                          j === 0 ? "font-medium text-ink" : "text-ink",
                          c.numeric && "text-right tabular-nums",
                          String(row[c.key]).includes("weak") && "text-warning",
                          row[c.key] === "missing" && "text-danger",
                        )}
                      >
                        {show(row[c.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {r.totals && (
                <tfoot>
                  <tr className="bg-table-head font-semibold">
                    {r.columns.map((c) => (
                      <td key={c.key} className={cn("h-10 px-4 text-ink", c.numeric && "text-right tabular-nums")}>
                        {show(r.totals![c.key] ?? "")}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </Card>
      <Card className="mt-4 p-5">
        <p className="text-[13px] font-semibold text-ink">{r.note ? "About these figures" : "Evidence stays attached to every punch"}</p>
        <p className="mt-1 text-xs text-subtle">{r.note ?? "Card, password and manually edited records are labelled, so reviewers can open the original evidence from the timesheet."}</p>
      </Card>
    </>
  );
}
