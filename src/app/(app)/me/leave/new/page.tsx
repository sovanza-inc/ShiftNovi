import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Card, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { employees } from "@/db/schema";
import { fmtTime } from "@/lib/format";
import { myLeave } from "@/lib/leave";
import { addDays } from "@/lib/leave-calc";
import { shiftHours, ymdIn } from "@/lib/roster";
import { requireRole } from "@/lib/session";
import { LeaveForm } from "./leave-form";

export const metadata = { title: "Request leave" };

const dayShort = (ymd: string) => new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`));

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
            return { day, hours: Math.round(shiftHours(s) * 100) / 100, label: `${dayShort(day)} ${fmtTime(s.startsAt)}–${fmtTime(s.endsAt)}` };
          })}
        />
        <p className="mt-4 text-[11px] text-subtle">Attaching a medical certificate or other document is coming soon. Your manager may ask for one separately.</p>
      </Card>
    </>
  );
}
