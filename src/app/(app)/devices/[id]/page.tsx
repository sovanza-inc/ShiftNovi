import { and, asc, count, desc, eq, gte, max } from "drizzle-orm";
import { ArrowLeft, CircleHelp, ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PunchTable } from "@/components/attendance/punch-table";
import { Badge, buttonClass, Card, cn, EmptyState, PageHeader, PillTabs } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { deviceCommands, deviceEvents, devices, deviceUsers, employees, punches, sites } from "@/db/schema";
import { deviceHealth, healthLabel, healthTone } from "@/lib/attendance/devices";
import { fmtAgo, fmtTime } from "@/lib/format";
import { todaysPunches } from "@/lib/attendance/queries";
import { requireRole } from "@/lib/auth/session";
import { opLabel, SAFE_COMMANDS, type SafeCommand } from "@/lib/zk/protocol";
import { mapTerminalUser, queueCommand } from "../actions";
import { startOfToday } from "@/lib/dates";

export const metadata = { title: "Device" };

const TABS = {
  overview: "Overview",
  settings: "Upload settings",
  commands: "Commands",
  events: "Event log",
  reconciliation: "Reconciliation",
  uploads: "Upload log",
  people: "People",
} as const;
type Tab = keyof typeof TABS;
const commandTone = { pending: "neutral", sent: "info", done: "success", failed: "danger" } as const;
const nf = new Intl.NumberFormat("en-AU");

function Stat({ label, value, foot, tone }: { label: string; value: React.ReactNode; foot: React.ReactNode; tone?: "danger" }) {
  return (
    <Card className="p-5">
      <p className="text-xs text-subtle">{label}</p>
      <p className={cn("mt-1 text-[26px] leading-9 font-semibold text-navy", tone === "danger" && "text-danger")}>{value}</p>
      <p className="text-[11px] text-subtle">{foot}</p>
    </Card>
  );
}

function Rows({ title, rows }: { title: string; rows: [string, React.ReactNode][] }) {
  return (
    <Card className="p-5">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <dl className="mt-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-4 py-2.5 text-xs">
            <dt className="text-subtle">{k}</dt>
            <dd className="text-right font-medium text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** Figma DV3–DV8: one terminal, with tabs for settings, commands, events, reconciliation and uploads. */
export default async function DevicePage({ params, searchParams }: PageProps<"/devices/[id]">) {
  const { id } = await params;
  const { active } = await requireRole("admin");
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const sp = await searchParams;
  const tab: Tab = typeof sp.tab === "string" && sp.tab in TABS ? (sp.tab as Tab) : "overview";
  const since = startOfToday();

  const data = await withTenant(active.tenantId, async (tx) => {
    const [row] = await tx.select({ d: devices, site: sites.name }).from(devices).leftJoin(sites, eq(sites.id, devices.siteId)).where(eq(devices.id, id));
    if (!row) return null;
    const [recent, terminalUsers, staff, commands, events, [today], [lastUpload], [security24h]] = await sequential([
      todaysPunches(tx, new Date(0), { limit: 25, deviceId: id }),
      tx.select().from(deviceUsers).where(eq(deviceUsers.deviceId, id)).orderBy(asc(deviceUsers.pin)),
      tx.select({ id: employees.id, firstName: employees.firstName, lastName: employees.lastName, code: employees.code }).from(employees).orderBy(employees.firstName),
      tx.select().from(deviceCommands).where(eq(deviceCommands.deviceId, id)).orderBy(desc(deviceCommands.createdAt)).limit(15),
      tx.select().from(deviceEvents).where(eq(deviceEvents.deviceId, id)).orderBy(desc(deviceEvents.occurredAt)).limit(30),
      tx
        .select({ n: count(), latest: max(punches.punchedAt) })
        .from(punches)
        .where(and(eq(punches.deviceId, id), gte(punches.punchedAt, since))),
      tx
        .select({ at: max(punches.createdAt) })
        .from(punches)
        .where(eq(punches.deviceId, id)),
      tx
        .select({ n: count() })
        .from(deviceEvents)
        .where(and(eq(deviceEvents.deviceId, id), eq(deviceEvents.security, true), gte(deviceEvents.occurredAt, new Date(since.getTime() - 86400_000)))),
    ]);
    return { ...row, recent, terminalUsers, staff, commands, events, today, lastUpload: lastUpload?.at ?? null, security24h: security24h.n };
  });
  if (!data) notFound();

  const { d } = data;
  const health = deviceHealth(d.status, d.lastSeenAt);
  const checks = data.commands.filter((c) => c.command.startsWith("VERIFY SUM"));
  const lastCheck = checks.find((c) => c.status === "done");
  const unmapped = data.terminalUsers.filter((u) => !u.employeeId).length;
  const href = (t: Tab) => `/devices/${d.id}${t === "overview" ? "" : `?tab=${t}`}`;
  const shortName = d.name.split(" · ").at(-1);

  return (
    <>
      <Link href="/devices" className="mb-3 inline-flex items-center gap-1.5 text-xs text-subtle hover:text-ink">
        <ArrowLeft className="size-4" /> All devices
      </Link>
      <PageHeader
        title={shortName ?? d.name}
        meta={
          <>
            {[d.model, `SN ${d.serialNumber}`, data.site].filter(Boolean).join(" · ")}
            <Badge tone={healthTone[health]}>{healthLabel[health]}</Badge>
          </>
        }
      />

      <PillTabs label="Device sections" className="mb-5" items={(Object.keys(TABS) as Tab[]).map((t) => ({ href: href(t), label: TABS[t], active: tab === t }))} />

      {tab === "overview" && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Connection" value={healthLabel[health]} tone={health === "offline" ? "danger" : undefined} foot={`Last poll ${fmtAgo(d.lastSeenAt)}`} />
            <Stat label="Enrolled users" value={d.info.users ?? data.terminalUsers.length} foot={unmapped ? `${unmapped} not linked to an employee` : "Count from terminal"} />
            <Stat label="Today's punches" value={data.today.n} foot={data.today.latest ? `Latest at ${fmtTime(data.today.latest)}` : "None yet today"} />
            <Stat label="Stored on terminal" value={d.info.records ? nf.format(Number(d.info.records)) : "—"} foot="Attendance records" />
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <Rows
              title="Device details"
              rows={[
                ["Firmware", d.firmware ?? d.info.firmware ?? "—"],
                ["Local IP", d.info.ip ?? "—"],
                ["Last public IP", d.lastIp ?? "—"],
                ["PUSH version", d.pushVersion ?? "—"],
                ["Faces enrolled", d.info.faces ? `${d.info.faces} · Count only` : "—"],
                ["Fingerprints enrolled", d.info.fingerprints ? `${d.info.fingerprints} · Count only` : "—"],
              ]}
            />
            <Rows
              title="Connection evidence"
              rows={[
                ["Last check-in", d.lastSeenAt ? `${fmtTime(d.lastSeenAt)} · ${fmtAgo(d.lastSeenAt)}` : "Never"],
                ["Attendance stamp", d.attlogStamp],
                ["Last attendance upload", data.lastUpload ? `${fmtTime(data.lastUpload)} · Accepted` : "None yet"],
                ["Operation log stamp", d.operlogStamp],
                ["Security events", data.security24h ? <span className="text-danger">{data.security24h} since yesterday</span> : "None since yesterday"],
              ]}
            />
          </div>
          <Card className="mt-5 p-5">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <CircleHelp className="size-5" strokeWidth={1.75} /> Biometrics stay on the device
            </p>
            <p className="mt-2 text-xs text-subtle">ShiftNovi stores enrolment counts and punch verification methods, not face or fingerprint templates.</p>
          </Card>
        </>
      )}

      {tab === "settings" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Rows
            title="What this terminal sends"
            rows={[
              [
                "Attendance records",
                <Badge key="a" tone="success">
                  Real time
                </Badge>,
              ],
              [
                "Operation log",
                <Badge key="o" tone="success">
                  On
                </Badge>,
              ],
              [
                "User names and PINs",
                <Badge key="u" tone="success">
                  On
                </Badge>,
              ],
              ["Check-in interval", "Every 10 seconds"],
              ["Retry after network error", "30 seconds"],
            ]}
          />
          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold">
              <ShieldCheck className="size-5 text-success" strokeWidth={1.75} /> Blocked by ShiftNovi
            </h2>
            <ul className="mt-3 grid gap-2.5 text-xs">
              {["Fingerprint templates", "Face templates", "User photos", "Attendance photos", "Card numbers and passwords"].map((x) => (
                <li key={x} className="flex items-center justify-between">
                  <span className="text-ink">{x}</span>
                  <Badge tone="neutral">Never uploaded</Badge>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[11px] text-subtle">These settings are sent to the terminal each time it connects. They can&apos;t be switched on from here.</p>
          </Card>
        </div>
      )}

      {tab === "commands" && (
        <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
          <Card className="h-fit p-5">
            <h2 className="text-[15px] font-semibold">Send a command</h2>
            <div className="mt-3 grid gap-2">
              {(Object.keys(SAFE_COMMANDS) as SafeCommand[]).map((k) => (
                <form key={k} action={queueCommand.bind(null, d.id, k)}>
                  <button className={cn(buttonClass.secondary, "w-full justify-start")}>{SAFE_COMMANDS[k].label}</button>
                </form>
              ))}
            </div>
            <p className="mt-3 text-[11px] leading-4 text-subtle">
              The terminal picks commands up on its next check-in (about 10 seconds). Deleting data on terminals isn&apos;t possible from ShiftNovi.
            </p>
          </Card>
          <CommandList commands={data.commands} />
        </div>
      )}

      {tab === "events" && (
        <Card className="overflow-hidden">
          {data.events.length === 0 ? (
            <EmptyState icon={<ShieldCheck className="size-5" />} title="No events reported" detail="Admin menu access, deleted records and settings changes on the terminal appear here." />
          ) : (
            <ul>
              {data.events.map((e) => (
                <li key={e.id} className="flex items-start gap-3 border-b border-line-soft px-5 py-3 text-xs last:border-0">
                  {e.security ? <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger" /> : <span className="mt-1.5 size-2 shrink-0 rounded-full bg-line" />}
                  <span className="flex-1">
                    <span className={cn("block text-[13px] font-medium", e.security ? "text-danger" : "text-ink")}>{opLabel(e.opCode)}</span>
                    <span className="text-subtle">
                      {fmtTime(e.occurredAt)} · {fmtAgo(e.occurredAt)}
                      {e.operator && e.operator !== "0" ? ` · by terminal user ${e.operator}` : ""}
                    </span>
                  </span>
                  {e.security && <Badge tone="danger">Security</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === "reconciliation" && (
        <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
          <Card className="h-fit p-5">
            <h2 className="text-[15px] font-semibold">Today&apos;s punch count</h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-subtle">ShiftNovi</dt>
                <dd className="text-2xl font-semibold text-navy">{data.today.n}</dd>
              </div>
              <div>
                <dt className="text-subtle">Terminal</dt>
                <dd className="text-2xl font-semibold text-navy">{lastCheck?.result?.AttlogSum ?? "—"}</dd>
              </div>
            </dl>
            {lastCheck?.result?.AttlogSum !== undefined && (
              <p className="mt-3">
                {Number(lastCheck.result.AttlogSum) === data.today.n ? <Badge tone="success">Counts match</Badge> : <Badge tone="warning">Counts differ — re-upload all punches</Badge>}
              </p>
            )}
            <form action={queueCommand.bind(null, d.id, "verify_today")} className="mt-4">
              <button className={cn(buttonClass.primary, "w-full")}>Check now</button>
            </form>
          </Card>
          <CommandList commands={checks} empty="No count checks yet." />
        </div>
      )}

      {tab === "uploads" && (
        <Card className="overflow-hidden">
          <PunchTable rows={data.recent} empty="No punches received yet." />
        </Card>
      )}

      {tab === "people" && (
        <Card className="overflow-hidden">
          <p className="px-5 pt-4 text-xs text-subtle">Link each terminal PIN to an employee. This never changes anything on the terminal.</p>
          <table className="mt-2 w-full text-xs">
            <tbody>
              {data.terminalUsers.map((u) => (
                <tr key={u.id} className="border-t border-line-soft">
                  <td className="w-20 px-5 py-2.5 font-mono text-[11px] text-ink">{u.pin}</td>
                  <td className="px-3 text-ink">{u.name ?? <span className="text-subtle">No name on terminal</span>}</td>
                  <td className="px-5 py-2">
                    <form action={mapTerminalUser.bind(null, u.id)} className="flex items-center justify-end gap-2">
                      <select name="employeeId" defaultValue={u.employeeId ?? ""} className="h-9 rounded-md border border-line bg-white px-2 text-xs">
                        <option value="">Not linked</option>
                        {data.staff.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.firstName} {s.lastName} · {s.code}
                          </option>
                        ))}
                      </select>
                      <button className={cn(buttonClass.secondary, "h-9")}>Save</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

type CommandRow = { id: string; command: string; status: keyof typeof commandTone; createdAt: Date; result: Record<string, string> | null };

function CommandList({ commands, empty = "No commands sent yet." }: { commands: CommandRow[]; empty?: string }) {
  return (
    <Card className="overflow-hidden">
      <div className="px-5 pt-4 text-[15px] font-semibold">History</div>
      {commands.length === 0 ? (
        <p className="px-5 py-8 text-center text-xs text-subtle">{empty}</p>
      ) : (
        <ul className="mt-2">
          {commands.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 border-t border-line-soft px-5 py-3 text-xs">
              <span className="min-w-0">
                <span className="block truncate font-mono text-[11px] text-ink">{c.command}</span>
                <span className="text-[11px] text-subtle">
                  {fmtAgo(c.createdAt)}
                  {c.result?.AttlogSum !== undefined ? ` · terminal has ${c.result.AttlogSum} punches` : ""}
                </span>
              </span>
              <Badge tone={commandTone[c.status]}>{c.status}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
