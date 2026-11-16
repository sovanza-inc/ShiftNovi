import { eq } from "drizzle-orm";
import Link from "next/link";
import { PunchTable } from "@/components/punch-table";
import { buttonClass, Card, CardHeader, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { employees, sites } from "@/db/schema";
import { fmtDate, startOfToday } from "@/lib/format";
import { todaysPunches } from "@/lib/queries";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Home" };

export default async function EmployeeHome() {
  const { user, active } = await requireRole("employee");
  const since = startOfToday();

  const { me, rows } = await withTenant(active.tenantId, async (tx) => {
    const [me] = await tx
      .select({ e: employees, site: sites.name })
      .from(employees)
      .leftJoin(sites, eq(sites.id, employees.siteId))
      .where(eq(employees.userId, user.id))
      .limit(1);
    // Employees only ever see their own punches.
    const rows = me ? await todaysPunches(tx, since, { limit: 20, employeeId: me.e.id }) : [];
    return { me, rows };
  });

  return (
    <>
      <PageHeader title={`Hi ${user.name.split(" ")[0]}`} meta={`${fmtDate(new Date())}${me?.site ? ` · ${me.site}` : ""}`} />
      <div className="grid grid-cols-3 gap-4">
        <Card className="col-span-2 border-primary/30 bg-pale p-6">
          <p className="text-sm font-medium text-primary">Next shift</p>
          <p className="mt-2 text-2xl font-semibold">Rostering arrives in the next build step</p>
          <p className="mt-1 text-sm text-ink/70">{me ? `${me.e.code} · ${me.e.jobTitle}` : "Your employee profile isn't linked yet."}</p>
          <Link href="/me/clock" className={`${buttonClass.primary} mt-5 bg-primary hover:bg-primary-hover`}>
            Clock in
          </Link>
        </Card>
        <Card className="p-6">
          <p className="text-sm text-muted">Punches today</p>
          <p className="mt-2 text-[28px] font-semibold text-navy">{rows.length}</p>
        </Card>
      </div>
      <Card className="mt-6">
        <CardHeader title="Today's punches" />
        <PunchTable rows={rows} empty="You haven't clocked in today." />
      </Card>
    </>
  );
}
