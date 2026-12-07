import { and, asc, eq, gte, isNull, lt } from "drizzle-orm";
import { CircleHelp, Clock3, Fingerprint, MapPin, PenLine, ScanFace, Smartphone } from "lucide-react";
import Link from "next/link";
import { buttonClass, Card, EmptyState, NotLinked, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { devices, punches, shifts, sites, tenants } from "@/db/schema";
import { clockState } from "@/lib/attendance/clock";
import { locationConsent, myEmployee } from "@/lib/people/employee";
import { fmtDate, fmtTime, punchTypeLabel, verifyLabel } from "@/lib/format";
import { requireRole } from "@/lib/auth/session";
import { effectivePolicy, mobileDefaults, outsidePolicy } from "@/lib/mobile/rules";
import { locationSettings, retentionLabel } from "@/lib/settings";
import { recordLocationConsent } from "./actions";
import { ClockPanel } from "./clock-panel";
import { startOfToday } from "@/lib/dates";

export const metadata = { title: "Clock" };

const DAY = 86400_000;

/** Figma EW2 / EW3 (and C4 consent): clock in from the browser, checked against the site boundary. */
export default async function MeClockPage({ searchParams }: PageProps<"/me/clock">) {
  const { user, active } = await requireRole("employee");
  const sp = await searchParams;
  const now = new Date();
  const since = startOfToday();

  const data = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return null;
    const [consent, siteRows, todayShifts, todayPunches, [tenant]] = await sequential([
      locationConsent(tx, me.e.id),
      tx.select().from(sites).orderBy(asc(sites.name)),
      tx
        .select()
        .from(shifts)
        .where(and(eq(shifts.employeeId, me.e.id), eq(shifts.status, "published"), gte(shifts.startsAt, since), lt(shifts.startsAt, new Date(since.getTime() + DAY))))
        .orderBy(asc(shifts.startsAt)),
      tx
        .select({
          id: punches.id,
          punchedAt: punches.punchedAt,
          type: punches.type,
          source: punches.source,
          verifyMode: punches.verifyMode,
          withinGeofence: punches.withinGeofence,
          device: devices.name,
          siteId: punches.siteId,
        })
        .from(punches)
        .leftJoin(devices, eq(devices.id, punches.deviceId))
        .where(and(eq(punches.employeeId, me.e.id), gte(punches.punchedAt, since), isNull(punches.voidedAt)))
        .orderBy(asc(punches.punchedAt)),
      tx.select({ locationSettings: tenants.locationSettings, mobileDefaults: tenants.mobileDefaults }).from(tenants).where(eq(tenants.id, active.tenantId)),
    ]);
    return { me, consent, siteRows, todayShifts, todayPunches, settings: locationSettings(tenant.locationSettings), policy: effectivePolicy(mobileDefaults(tenant.mobileDefaults), me.e.clockPolicy) };
  });

  if (!data) {
    return <NotLinked />;
  }
  const { me, consent, siteRows, todayShifts, todayPunches, settings } = data;
  // Consent only counts for the current version of the notice; publishing a new version asks again.
  const consented = consent?.decision === "accepted" && consent.version === String(settings.noticeVersion);
  const askedBefore = consent && consent.version !== String(settings.noticeVersion);
  const name = `${me.e.firstName} ${me.e.lastName}`;
  const shift = todayShifts[0] ?? null;
  const chosen = siteRows.find((s) => s.id === sp.site) ?? siteRows.find((s) => s.id === shift?.siteId) ?? siteRows.find((s) => s.id === me.e.siteId) ?? siteRows[0];

  // Worked time so far today: closed working segments, plus the one still running.
  let workedBeforeMin = 0;
  let breakMin = 0;
  let segStart: Date | null = null;
  let breakStart: Date | null = null;
  for (const p of todayPunches) {
    if (p.type === "in" || p.type === "break_end") {
      if (p.type === "break_end" && breakStart) breakMin += (p.punchedAt.getTime() - breakStart.getTime()) / 60_000;
      segStart = p.punchedAt;
      breakStart = null;
    } else if ((p.type === "break_start" || p.type === "out") && segStart) {
      workedBeforeMin += (p.punchedAt.getTime() - segStart.getTime()) / 60_000;
      segStart = null;
      if (p.type === "break_start") breakStart = p.punchedAt;
    }
  }
  const { state, actions: allowed } = clockState(todayPunches);
  // Clock-In & Access: break buttons only when breaks are allowed for this person.
  const actions = data.policy.breaks ? allowed : allowed.filter((a) => a !== "break_start" && a !== "break_end");

  return (
    <>
      <PageHeader
        title="Your attendance"
        meta={`${fmtDate(now)} · ${chosen?.name ?? "No site"}`}
        actions={
          siteRows.length > 1 ? (
            <form className="flex gap-2">
              <select name="site" defaultValue={chosen?.id} aria-label="Site" className="h-9 rounded-md border border-line bg-white px-3 text-xs text-ink">
                {siteRows.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button className={buttonClass.secondary}>Change site</button>
            </form>
          ) : null
        }
      />
      <p className="-mt-2 mb-4 text-[11px] text-subtle">Arrival reminders and automatic clock-in are available in the iOS and Android apps only.</p>

      {!settings.enabled ? (
        <Card>
          <EmptyState
            icon={<MapPin className="size-5" />}
            title="Clocking in from a browser is turned off"
            detail="Your workspace records attendance on the site terminal. Your punches from the terminal still show below."
          />
        </Card>
      ) : !consented ? (
        <Card className="max-w-2xl p-6">
          <span className="flex size-10 items-center justify-center rounded-lg bg-pale text-primary">
            <MapPin className="size-5" />
          </span>
          <h2 className="mt-3 text-lg font-semibold">
            Location notice <span className="text-xs font-normal text-subtle">· version {settings.noticeVersion}</span>
          </h2>
          {askedBefore && (
            <p className="mt-2 rounded-md bg-pale px-3 py-2 text-xs text-navy">{active.tenantName} updated this notice. Please read it and accept again to keep clocking in from the browser.</p>
          )}
          <p className="mt-2 text-[13px] leading-6 whitespace-pre-line text-ink/80">{settings.noticeText}</p>
          <ul className="mt-3 grid gap-1 text-xs text-subtle">
            <li>· Locations are kept with your attendance records for {retentionLabel(settings.retentionDays)}.</li>
            <li>· You can withdraw consent at any time under Profile &amp; privacy.</li>
            <li>· If you decline, use the site terminal to clock in instead.</li>
          </ul>
          {consent?.decision === "declined" && !askedBefore && (
            <p className="mt-3 rounded-md bg-warning-soft px-3 py-2 text-xs text-warning">You declined this notice, so clocking in from the browser is off. You can accept it now.</p>
          )}
          <div className="mt-5 flex gap-2">
            <form action={recordLocationConsent.bind(null, "accepted")}>
              <button className={buttonClass.primary}>Accept and continue</button>
            </form>
            {(consent?.decision !== "declined" || askedBefore) && (
              <form action={recordLocationConsent.bind(null, "declined")}>
                <button className={buttonClass.secondary}>Decline</button>
              </form>
            )}
          </div>
        </Card>
      ) : chosen?.latitude && chosen.longitude ? (
        <ClockPanel
          employee={{ name, code: me.e.code, photoUrl: me.e.photoUrl, team: me.team, jobTitle: me.e.jobTitle }}
          restrictToRadius={outsidePolicy(settings) === "prevent" && data.policy.in.geofence}
          site={{ id: chosen.id, name: chosen.name, address: chosen.address, lat: Number(chosen.latitude), lng: Number(chosen.longitude), radiusM: chosen.radiusM }}
          shift={shift ? { start: fmtTime(shift.startsAt), end: fmtTime(shift.endsAt), startMs: shift.startsAt.getTime(), endMs: shift.endsAt.getTime(), breakMinutes: shift.breakMinutes } : null}
          state={state}
          actions={actions}
          workedBeforeMin={workedBeforeMin}
          openSinceMs={segStart?.getTime() ?? null}
          breakMin={breakMin}
          nowMs={now.getTime()}
        >
          <Card className="overflow-hidden">
            <div className="flex items-center px-5 pt-4 pb-3">
              <h2 className="text-[15px] font-semibold">Today’s punches</h2>
              <span className="flex-1" />
              <span className="text-[11px] text-subtle">
                {todayPunches.length} recorded event{todayPunches.length === 1 ? "" : "s"}
              </span>
            </div>
            {todayPunches.length === 0 ? (
              <p className="px-5 pb-5 text-xs text-subtle">Nothing yet today. Punches from the site terminal show here too.</p>
            ) : (
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                    <th className="h-8 px-5 font-medium">Event</th>
                    <th className="px-3 font-medium">Time</th>
                    <th className="px-3 font-medium">Source</th>
                    <th className="px-5 font-medium">Verification</th>
                  </tr>
                </thead>
                <tbody>
                  {todayPunches.map((p) => {
                    const Icon =
                      p.source === "manual"
                        ? PenLine
                        : p.source === "web" || p.source === "mobile"
                          ? Smartphone
                          : p.verifyMode === "fingerprint"
                            ? Fingerprint
                            : p.verifyMode === "face"
                              ? ScanFace
                              : Clock3;
                    return (
                      <tr key={p.id} className="border-b border-line-soft last:border-0">
                        <td className="h-11 px-5">
                          <span className="flex items-center gap-2.5 text-[13px] text-ink">
                            <Icon className="size-4 text-subtle" strokeWidth={1.75} />
                            {punchTypeLabel[p.type] ?? "Punch"}
                          </span>
                        </td>
                        <td className="px-3 text-[13px] font-semibold text-ink">{fmtTime(p.punchedAt)}</td>
                        <td className="px-3 text-subtle">
                          {p.source === "terminal" ? (p.device ?? "Site terminal") : p.source === "manual" ? "Added by manager" : p.source === "web" ? "Browser" : "Mobile app"}
                        </td>
                        <td className="px-5 text-subtle">
                          {p.verifyMode ? verifyLabel[p.verifyMode] : p.withinGeofence ? "Location · within boundary" : p.source === "manual" ? "Reason recorded" : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <div className="flex items-center gap-2 border-t border-line-soft px-5 py-3 text-[11px] text-subtle">
              <CircleHelp className="size-3.5" /> Missed a punch? Your manager can add it with a reason before approving your timesheet.
              <span className="flex-1" />
              <Link href="/me/timesheets" className={buttonClass.link}>
                My timesheets
              </Link>
            </div>
          </Card>
        </ClockPanel>
      ) : (
        <Card>
          <EmptyState
            icon={<MapPin className="size-5" />}
            title="This site has no location yet"
            detail="Your admin needs to set the site’s address and boundary. Until then, clock in at the site terminal."
          />
        </Card>
      )}
    </>
  );
}
