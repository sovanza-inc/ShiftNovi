import { Banknote, Download } from "lucide-react";
import { Badge, buttonClass, Card, CardHeader, EmptyState, Kpi, Notice, PageHeader, Table, Td, Th, THead, Tr } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { dollars } from "@/lib/expenses/rules";
import { fmtDateTime } from "@/lib/format";
import { canMarkPaid, canVoid, EXPORT_STATE, exportState, listExports, loadPayrollRun } from "@/lib/payroll/run";
import { periodOptions } from "@/lib/reports";
import { listOpenAdjustments } from "@/lib/people/rates-db";
import { exportPayroll, markPaid, resolvePayChange, voidPayrollExport } from "./actions";

export const metadata = { title: "Payroll" };

const h = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-AU");

/** Payroll: approved data for a pay period, who is blocked, and the export. Admins only. */
export default async function PayrollPage({ searchParams }: PageProps<"/payroll">) {
  const { active } = await requireRole("admin");
  const sp = await searchParams;
  const periodParam = typeof sp.period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.period) ? sp.period : undefined;
  const d = await withTenant(active.tenantId, async (tx) => {
    const run = await loadPayrollRun(tx, active.tenantId, periodParam);
    return { run, periods: await periodOptions(tx, active.tenantId), exports: await listExports(tx), flags: await listOpenAdjustments(tx) };
  });
  const { run } = d;
  const t = run.prep.totals;
  const money = t.expensesCents + t.mileageCents + t.productionCents;
  const error = typeof sp.error === "string" ? sp.error : undefined;

  return (
    <>
      <PageHeader title="Payroll" meta="Approved hours, expenses, mileage and production, ready to hand to your payroll software." />
      {typeof sp.exported === "string" && <Notice>Export created. Download it from the history below.</Notice>}
      {error && <p className="mb-4 rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-[13px] text-danger">{error}</p>}
      {d.flags.length > 0 && (
        <Card className="mb-5 overflow-hidden border-warning/40">
          <CardHeader title="Pay changes needing review" />
          <p className="border-t border-line-soft px-4 py-2 text-[11px] text-subtle">A pay rate was changed from a past date, so these approved or exported periods may be wrong. Recalculate or adjust them, then record what you did.</p>
          <ul>
            {d.flags.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3 border-t border-line-soft px-4 py-2.5 text-[13px]">
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-ink">{f.person}</span> <span className="text-xs text-subtle">pay period from {f.periodStart}: {f.kind === "exported" ? "already exported" : "timesheet already approved"}</span>
                  <span className="block text-[11px] text-subtle">{f.reason}</span>
                </span>
                <form action={resolvePayChange.bind(null, f.id)} className="flex items-center gap-2">
                  <input name="note" placeholder="What was done" maxLength={300} className="h-8 w-56 rounded-md border border-line bg-white px-2 text-xs" />
                  <button className={buttonClass.row}>Mark reviewed</button>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card className="mb-5 p-4">
        <form className="flex flex-wrap items-end gap-3" method="get">
          <label className="grid gap-1 text-xs text-subtle">
            Pay period
            <select name="period" defaultValue={run.period.startYmd} className="h-10 rounded-md border border-line bg-white px-3 text-xs text-ink">
              {d.periods.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <button className={buttonClass.secondary}>Show</button>
        </form>
      </Card>
      <div className="mb-5 grid gap-4 sm:grid-cols-4">
        <Kpi label="People in this export" value={t.people} foot={run.prep.blocked.length ? `${run.prep.blocked.length} blocked` : undefined} />
        <Kpi label="Ordinary + overtime hours" value={h(t.ordinary + t.overtime)} foot={run.includeHours ? undefined : "Already exported"} />
        <Kpi label="Leave hours" value={h(t.leave)} />
        <Kpi label="Reimbursements and production" value={dollars(money)} />
      </div>

      <Card className="mb-5 overflow-hidden">
        <CardHeader title="Ready to export" />
        {run.prep.lines.length === 0 ? (
          <EmptyState
            icon={<Banknote className="size-5" />}
            title="Nothing to export"
            detail={run.includeHours ? "No approved hours or approved claims, trips or production for this pay period yet." : "Everything approved for this period has already been exported."}
          />
        ) : (
          <Table>
            <THead>
              <Th>Person</Th>
              <Th>Payroll ID</Th>
              <Th className="text-right">Ordinary h</Th>
              <Th className="text-right">Overtime h</Th>
              <Th className="text-right">Leave h</Th>
              <Th className="text-right">Expenses</Th>
              <Th className="text-right">Mileage</Th>
              <Th className="text-right">Production</Th>
            </THead>
            <tbody>
              {run.prep.lines.map((l) => (
                <Tr key={l.person.id}>
                  <Td className="font-medium">{l.person.name}</Td>
                  <Td>{l.person.payrollId || "—"}</Td>
                  <Td className="text-right">{h(l.ordinary)}</Td>
                  <Td className="text-right">{h(l.overtime)}</Td>
                  <Td className="text-right">{h(l.leave)}</Td>
                  <Td className="text-right">{dollars(l.person.expensesCents)}</Td>
                  <Td className="text-right">{dollars(l.person.mileageCents)}</Td>
                  <Td className="text-right">{dollars(l.person.productionCents)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        <div className="flex flex-wrap items-center gap-3 border-t border-line-soft p-4">
          <form action={exportPayroll}>
            <input type="hidden" name="period" value={run.period.startYmd} />
            <button className={buttonClass.primary} disabled={run.prep.lines.length === 0}>
              <Download className="size-4" aria-hidden /> Export payroll data
            </button>
          </form>
          <p className="flex-1 text-[11px] text-subtle">
            Only approved data is included, and anything exported is marked so it can&rsquo;t be exported again. No payroll provider is connected yet, so this creates a CSV you can import by hand.
          </p>
        </div>
      </Card>

      {run.prep.blocked.length > 0 && (
        <Card className="mb-5 overflow-hidden">
          <CardHeader title="Blocked" />
          <ul className="border-t border-line-soft">
            {run.prep.blocked.map((b) => (
              <li key={b.person.id} className="flex flex-wrap items-center gap-3 border-b border-line-soft px-4 py-2.5 text-[13px] last:border-0">
                <span className="font-medium text-ink">{b.person.name}</span>
                <Badge tone="warning">Blocked</Badge>
                <span className="text-xs text-subtle">{b.reason}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="overflow-hidden">
        <CardHeader title="Export history" />
        {d.exports.length === 0 ? (
          <EmptyState
            icon={<Banknote className="size-5" />}
            title="No exports yet"
            detail="Exports you create appear here to download again. Mark one as paid once payroll has processed it; void one that was wrong to release what it contained."
          />
        ) : (
          <Table>
            <THead>
              <Th>Created</Th>
              <Th>Pay period</Th>
              <Th>Contains</Th>
              <Th className="text-right">People</Th>
              <Th>Status</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </THead>
            <tbody>
              {d.exports.map((x) => {
                const state = exportState(x);
                return (
                  <Tr key={x.id}>
                    <Td>{fmtDateTime(x.createdAt)}</Td>
                    <Td>{x.periodLabel}</Td>
                    <Td>{x.includesHours ? "Hours, leave and approved claims" : "Approved claims only"}</Td>
                    <Td className="text-right">{x.people}</Td>
                    <Td>
                      <Badge tone={EXPORT_STATE[state].tone}>{EXPORT_STATE[state].label}</Badge>
                    </Td>
                    <Td>
                      <span className="flex gap-2">
                        <a href={`/payroll/export/${x.id}`} className={buttonClass.row}>
                          Download
                        </a>
                        {canMarkPaid(state) && (
                          <form action={markPaid.bind(null, x.id)}>
                            <button className={buttonClass.row}>Mark as paid</button>
                          </form>
                        )}
                        {canVoid(state) && (
                          <form action={voidPayrollExport.bind(null, x.id)}>
                            <button className={buttonClass.row}>Void</button>
                          </form>
                        )}
                      </span>
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
