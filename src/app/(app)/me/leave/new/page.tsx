import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Card, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { employees } from "@/db/schema";
import { fmtDay, fmtTime } from "@/lib/format";
import { myLeave } from "@/lib/leave";
import { shiftHours } from "@/lib/roster";
import { requireRole } from "@/lib/auth/session";
import { LeaveForm } from "./leave-form";
import { addDays, ymdIn } from "@/lib/dates";

export const metadata = { title: "Request leave" };

/** Figma EW8: request leave with balance, hours estimate and roster clash warning. */
export default async function RequestLeavePage() {
  const { user, active } = await requireRole("employee");
  const today = ymdIn(new Date());
  const data = await withTenant(active.tenantId, async (tx) => {
    const [e] = await tx.select({ id: employees.id }).from(employees).where(eq(employees.userId, user.id)).limit(1);
    return e ? myLeave(tx, e.id, today) : null;
  });
  if (!data) redirect("/me/leave");

  return (
    <>
      <PageHeader title="Request leave" meta="Your manager will review the dates and any roster impact." />
      <Card className="max-w-2xl p-6">
        <h2 className="mb-4 text-[15px] font-semibold">Request details</h2>
        <LeaveForm
          today={today}
          minDate={addDays(today, -14)}
          types={data.types.map((t) => ({ id: t.id, name: t.name, tracksBalance: t.tracksBalance, balance: data.balances.find((b) => b.typeId === t.id)?.hours ?? null }))}
          shifts={data.upcoming.map((s) => {
            const day = ymdIn(s.startsAt);
            return { day, hours: Math.round(shiftHours(s) * 100) / 100, label: `${fmtDay(day)} ${fmtTime(s.startsAt)}–${fmtTime(s.endsAt)}` };
          })}
        />
        <p className="mt-4 text-[11px] text-subtle">Attaching a medical certificate or other document is coming soon. Your manager may ask for one separately.</p>
      </Card>
    </>
  );
}
