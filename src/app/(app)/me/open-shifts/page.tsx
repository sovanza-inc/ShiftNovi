import { and, asc, desc, eq, gt, isNull } from "drizzle-orm";
import { CircleHelp, Hand } from "lucide-react";
import { Badge, buttonClass, Card, cn, EmptyState, InfoCard, Notice, NotLinked, PageHeader, PillTabs } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { shiftClaims, shifts, sites, teams } from "@/db/schema";
import { myEmployee } from "@/lib/people/employee";
import { fmtDayOf, fmtTime } from "@/lib/format";
import { leaveBetween } from "@/lib/leave";
import { requireRole } from "@/lib/auth/session";
import { claimShift, withdrawClaim } from "./actions";
import { addDays, ymdIn } from "@/lib/dates";

export const metadata = { title: "Open shifts" };

const errors: Record<string, string> = {
  gone: "That shift has already been filled or removed.",
  clash: "You already have a shift that overlaps that one.",
  leave: "You have leave booked that day.",
  documents: "A document required for this shift is missing or expired. Upload a current one or ask your manager.",
  unlinked: "Your login isn't linked to an employee record yet.",
};
const claimTone = { pending: "warning", approved: "success", declined: "danger", withdrawn: "neutral" } as const;
const claimLabel = { pending: "Waiting for manager", approved: "Approved · on your roster", declined: "Declined", withdrawn: "Withdrawn" } as const;

/** Figma EW5: open shifts at the employee's site; claim, then a manager approves. */
export default async function OpenShiftsPage({ searchParams }: PageProps<"/me/open-shifts">) {
  const { user, active } = await requireRole("employee");
  const sp = await searchParams;
  const tab = sp.tab === "claims" ? "claims" : "available";
  const today = ymdIn(new Date());

  const data = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return null;
    const [open, mine, claims, leave] = await sequential([
      tx
        .select({ s: shifts, site: sites.name, team: teams.name })
        .from(shifts)
        .innerJoin(sites, eq(sites.id, shifts.siteId))
        .leftJoin(teams, eq(teams.id, shifts.teamId))
        .where(and(isNull(shifts.employeeId), eq(shifts.status, "published"), gt(shifts.startsAt, new Date()), me.e.siteId ? eq(shifts.siteId, me.e.siteId) : undefined))
        .orderBy(asc(shifts.startsAt)),
      tx
        .select({ startsAt: shifts.startsAt, endsAt: shifts.endsAt })
        .from(shifts)
        .where(and(eq(shifts.employeeId, me.e.id), gt(shifts.endsAt, new Date()))),
      tx
        .select({ c: shiftClaims, startsAt: shifts.startsAt, endsAt: shifts.endsAt, breakMinutes: shifts.breakMinutes, site: sites.name })
        .from(shiftClaims)
        .innerJoin(shifts, eq(shifts.id, shiftClaims.shiftId))
        .innerJoin(sites, eq(sites.id, shifts.siteId))
        .where(eq(shiftClaims.employeeId, me.e.id))
        .orderBy(desc(shiftClaims.createdAt))
        .limit(30),
      leaveBetween(tx, today, addDays(today, 120), { employeeId: me.e.id }),
    ]);
    return { open, mine, claims, leave };
  });
  if (!data) {
    return <NotLinked />;
  }
  const claimed = new Map(data.claims.filter((c) => c.c.status === "pending").map((c) => [c.c.shiftId, c.c.id]));
  const blocker = (s: { startsAt: Date; endsAt: Date }) => {
    if (data.mine.some((m) => m.startsAt < s.endsAt && m.endsAt > s.startsAt)) return "Clashes with your shift";
    const d = ymdIn(s.startsAt);
    if (data.leave.some((l) => l.startDate <= d && l.endDate >= d)) return "You have leave that day";
    return null;
  };
  const pendingCount = data.claims.filter((c) => c.c.status === "pending").length;
  return (
    <>
      <PageHeader title="Open shifts" meta="Available shifts at your site. Claim one and your manager confirms it." />
      {sp.claimed === "1" && <Notice>Claim sent. The shift appears on your roster once your manager approves it.</Notice>}
      {typeof sp.error === "string" && errors[sp.error] && <Notice tone="danger">{errors[sp.error]}</Notice>}
      <PillTabs
        label="Open shifts"
        items={[
          { href: "/me/open-shifts", label: "Available", active: tab === "available", count: data.open.length },
          { href: "/me/open-shifts?tab=claims", label: "My claims", active: tab === "claims", count: pendingCount },
        ]}
      />

      <Card className="overflow-hidden">
        {tab === "available" ? (
          data.open.length === 0 ? (
            <EmptyState icon={<Hand className="size-5" />} title="No open shifts right now" detail="When your manager posts an open shift at your site, it appears here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs whitespace-nowrap">
                <thead>
                  <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                    <th className="h-10 px-4 font-medium">Date</th>
                    <th className="px-3 font-medium">Shift</th>
                    <th className="px-3 font-medium">Site / team</th>
                    <th className="px-3 font-medium">Break</th>
                    <th className="px-3 font-medium">Status</th>
                    <th className="px-4 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.open.map(({ s, site, team }) => {
                    const block = blocker(s);
                    const claimId = claimed.get(s.id);
                    return (
                      <tr key={s.id} className="border-b border-line-soft">
                        <td className="h-12 px-4 text-[13px] font-medium text-ink">{fmtDayOf(s.startsAt)}</td>
                        <td className="px-3 text-[13px] text-ink">
                          {fmtTime(s.startsAt)}–{fmtTime(s.endsAt)}
                          {s.role && <span className="ml-2 text-[11px] text-subtle">{s.role}</span>}
                        </td>
                        <td className="px-3 text-[13px] text-ink">{[site, team].filter(Boolean).join(" · ")}</td>
                        <td className="px-3 text-[13px] text-ink">{s.breakMinutes} min</td>
                        <td className="px-3">{claimId ? <Badge tone="warning">Claimed</Badge> : block ? <Badge tone="neutral">{block}</Badge> : <Badge tone="info">Available</Badge>}</td>
                        <td className="px-4">
                          {claimId ? (
                            <form action={withdrawClaim.bind(null, claimId)}>
                              <button className={cn(buttonClass.secondary, "h-8 text-xs")}>Withdraw</button>
                            </form>
                          ) : (
                            <form action={claimShift.bind(null, s.id)}>
                              <button disabled={!!block} className={cn(buttonClass.secondary, "h-8 text-xs")}>
                                Claim shift
                              </button>
                            </form>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : data.claims.length === 0 ? (
          <EmptyState icon={<Hand className="size-5" />} title="No claims yet" detail="Shifts you claim appear here with your manager's decision." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead>
                <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                  <th className="h-10 px-4 font-medium">Date</th>
                  <th className="px-3 font-medium">Shift</th>
                  <th className="px-3 font-medium">Site</th>
                  <th className="px-3 font-medium">Status</th>
                  <th className="px-4 font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {data.claims.map(({ c, startsAt, endsAt, site }) => (
                  <tr key={c.id} className="border-b border-line-soft">
                    <td className="h-12 px-4 text-[13px] font-medium text-ink">{fmtDayOf(startsAt)}</td>
                    <td className="px-3 text-[13px] text-ink">
                      {fmtTime(startsAt)}–{fmtTime(endsAt)}
                    </td>
                    <td className="px-3 text-[13px] text-ink">{site}</td>
                    <td className="px-3">
                      <Badge tone={claimTone[c.status]}>{claimLabel[c.status]}</Badge>
                    </td>
                    <td className="px-4">
                      {c.status === "pending" && (
                        <form action={withdrawClaim.bind(null, c.id)}>
                          <button className={cn(buttonClass.secondary, "h-8 text-xs")}>Withdraw</button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <InfoCard icon={<CircleHelp className="size-4" />} title="Changes are managed by your manager" className="mt-4">
        Claiming isn’t a booking until your manager approves it. Shift swaps aren’t available yet.
      </InfoCard>
    </>
  );
}
