import { asc, count } from "drizzle-orm";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Drawer } from "@/components/drawer";
import { Badge, buttonClass, Card, cn, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { leaveRequests, leaveTypes } from "@/db/schema";
import { requireRole } from "@/lib/session";
import { saveLeaveType } from "../actions";
import { field, SettingsTabs } from "../tabs";

export const metadata = { title: "Leave types" };

/** Figma L5: leave types staff can request, with the payroll leave type each maps to. */
export default async function LeaveTypesPage({ searchParams }: PageProps<"/settings/leave-types">) {
  const { active } = await requireRole("admin");
  const sp = await searchParams;
  const [types, used] = await withTenant(active.tenantId, (tx) =>
    sequential([
      tx.select().from(leaveTypes).orderBy(asc(leaveTypes.sortOrder), asc(leaveTypes.name)),
      tx.select({ id: leaveRequests.leaveTypeId, n: count() }).from(leaveRequests).groupBy(leaveRequests.leaveTypeId),
    ]),
  );
  const editing = sp.type === "new" ? null : types.find((t) => t.id === sp.type);
  const open = sp.type === "new" || !!editing;
  const check = (name: string, label: string, on: boolean, help: string) => (
    <label className="flex items-start gap-2.5 text-xs text-ink">
      <input type="checkbox" name={name} defaultChecked={on} className="mt-0.5 size-4 accent-[#092d72]" />
      <span>
        {label}
        <span className="block text-[11px] text-subtle">{help}</span>
      </span>
    </label>
  );

  return (
    <>
      <PageHeader
        title="Leave types"
        meta="Balances come from payroll. ShiftNovi doesn't calculate accruals."
        actions={
          <Link href="/settings/leave-types?type=new" scroll={false} className={buttonClass.primary}>
            Add leave type
          </Link>
        }
      />
      <SettingsTabs current="/settings/leave-types" role={active.role} />
      {sp.saved === "1" && <div className="mb-4 rounded-lg border border-success/20 bg-success-soft px-4 py-2.5 text-xs text-success">Leave type saved.</div>}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead>
              <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                <th className="h-10 px-4 font-medium">Leave type</th>
                <th className="px-3 font-medium">Paid</th>
                <th className="px-3 font-medium">Balance</th>
                <th className="px-3 font-medium">Payroll mapping</th>
                <th className="px-3 font-medium">Requests</th>
                <th className="px-3 font-medium">Status</th>
                <th className="px-4 font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {types.map((t) => (
                <tr key={t.id} className="border-b border-line-soft">
                  <td className="h-12 px-4 text-[13px] font-medium text-ink">{t.name}</td>
                  <td className="px-3 text-[13px] text-ink">{t.paid ? "Yes" : "No"}</td>
                  <td className="px-3 text-[13px] text-ink">{t.tracksBalance ? "From payroll" : "—"}</td>
                  <td className="px-3 text-[13px] text-ink">{t.payrollCode ? <span className="font-mono text-xs">{t.payrollCode}</span> : <span className="text-subtle">Not mapped</span>}</td>
                  <td className="px-3 text-[13px] text-ink">{used.find((u) => u.id === t.id)?.n ?? 0}</td>
                  <td className="px-3">{t.active ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Hidden</Badge>}</td>
                  <td className="px-4">
                    <Link href={`/settings/leave-types?type=${t.id}`} scroll={false} className={cn(buttonClass.secondary, "h-8 text-xs")}>
                      Edit type
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 text-[11px] text-subtle">{types.length} leave types · Hidden types can’t be requested but keep their history</div>
      </Card>

      {open && (
        <Drawer title={editing ? "Edit leave type" : "Add leave type"} close="/settings/leave-types">
          <ActionForm action={saveLeaveType} submit={editing ? "Save changes" : "Add leave type"}>
            {editing && <input type="hidden" name="id" value={editing.id} />}
            <label className="grid gap-1.5 text-xs text-ink">
              Name
              <input name="name" defaultValue={editing?.name} required className={field} placeholder="e.g. Study leave" />
            </label>
            <label className="grid gap-1.5 text-xs text-ink">
              Payroll leave type code
              <input name="payrollCode" defaultValue={editing?.payrollCode ?? ""} className={field} placeholder="e.g. ANNUAL" />
              <span className="text-[11px] text-subtle">Matched to your payroll provider’s leave type when approved leave is exported.</span>
            </label>
            {check("paid", "Paid leave", editing?.paid ?? true, "Unpaid leave is still exported so payroll knows about the absence.")}
            {check("tracksBalance", "Check the balance", editing?.tracksBalance ?? true, "Requests over the balance from payroll are refused.")}
            {check("active", "Staff can request it", editing?.active ?? true, "Untick to hide it without losing past requests.")}
          </ActionForm>
        </Drawer>
      )}
    </>
  );
}
