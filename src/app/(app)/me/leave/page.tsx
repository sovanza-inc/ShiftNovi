import { eq } from "drizzle-orm";
import { CalendarCheck, CircleCheck, Users } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, cn, EmptyState, Kpi, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { employees } from "@/db/schema";
import { fmtAgo } from "@/lib/format";
import { balanceSource, myLeave } from "@/lib/leave";
import { leaveRange } from "@/lib/leave-calc";
import { ymdIn } from "@/lib/roster";
import { requireRole } from "@/lib/session";
import { cancelLeave } from "./actions";

export const metadata = { title: "Leave" };

const statusTone = { pending: "warning", approved: "success", declined: "danger", cancelled: "neutral" } as const;
const statusLabel = { pending: "Pending", approved: "Approved", declined: "Declined", cancelled: "Withdrawn" } as const;

/** Figma EW7: balances from payroll, request history with status. */
export default async function MeLeavePage({ searchParams }: PageProps<"/me/leave">) {
  const { user, active } = await requireRole("employee");
  const sp = await searchParams;
  const data = await withTenant(active.tenantId, async (tx) => {
    const [e] = await tx.select({ id: employees.id }).from(employees).where(eq(employees.userId, user.id)).limit(1);
    return e ? myLeave(tx, e.id, ymdIn(new Date())) : null;
  });
  if (!data) {
    return (
      <Card>
        <EmptyState icon={<Users className="size-5" />} title="Your employee profile isn't linked yet" detail="Ask your manager to link your login to your employee record." />
      </Card>
    );
  }
  const pending = data.requests.filter((r) => r.status === "pending");
  const shown = data.balances.slice(0, 2);

  return (
    <>
      <PageHeader
        title="Leave"
        meta="Balances from payroll · Your requests and decisions."
        actions={
          <Link href="/me/leave/new" className={buttonClass.primary}>
            Request leave
          </Link>
        }
      />
      {sp.sent === "1" && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-success/20 bg-success-soft px-4 py-2.5 text-xs text-success">
          <CircleCheck className="size-4" /> Leave request sent. Your manager will review it and you’ll see the decision here.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        {shown.map((b) => (
          <Kpi key={b.typeId} label={b.name} value={b.hours != null ? `${b.hours.toFixed(1)} h` : "—"} foot={b.hours != null ? `${balanceSource(b.source)} · ${fmtAgo(b.updatedAt)}` : balanceSource(null)} />
        ))}
        <Kpi label="Pending requests" value={pending.length} foot={pending.length ? "Awaiting manager review" : "Nothing waiting"} />
      </div>

      <Card className="mt-5 overflow-hidden">
        {data.requests.length === 0 ? (
          <EmptyState
            icon={<CalendarCheck className="size-5" />}
            title="No leave requests yet"
            detail="Requests you send appear here with your manager's decision."
            action={
              <Link href="/me/leave/new" className={buttonClass.primary}>
                Request leave
              </Link>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs whitespace-nowrap">
                <thead>
                  <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                    <th className="h-10 px-4 font-medium">Type</th>
                    <th className="px-3 font-medium">Dates</th>
                    <th className="px-3 font-medium">Duration</th>
                    <th className="px-3 font-medium">Status</th>
                    <th className="px-3 font-medium">Note</th>
                    <th className="px-4 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.requests.map((r) => (
                    <tr key={r.id} className="border-b border-line-soft">
                      <td className="h-12 px-4 text-[13px] text-ink">{r.type}</td>
                      <td className="px-3 text-[13px] text-ink">{leaveRange(r.startDate, r.endDate, true)}</td>
                      <td className="px-3 text-[13px] text-ink">{r.partDay ? `${r.hours.toFixed(1)} h` : `${r.hours.toFixed(1)} h`}</td>
                      <td className="px-3">
                        <Badge tone={statusTone[r.status]}>{statusLabel[r.status]}</Badge>
                      </td>
                      <td className="max-w-64 truncate px-3 text-subtle" title={r.decisionComment ?? r.note ?? undefined}>
                        {r.decisionComment ? `Manager: ${r.decisionComment}` : (r.note ?? "—")}
                      </td>
                      <td className="px-4">
                        {r.status === "pending" ? (
                          <form action={cancelLeave.bind(null, r.id)}>
                            <button className={cn(buttonClass.secondary, "h-8 text-xs")}>Withdraw</button>
                          </form>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 text-[11px] text-subtle">
              {data.requests.length} record{data.requests.length === 1 ? "" : "s"}
            </div>
          </>
        )}
      </Card>
    </>
  );
}
