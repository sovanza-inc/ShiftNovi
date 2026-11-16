import { and, asc, count, desc, eq, gte } from "drizzle-orm";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PunchTable } from "@/components/punch-table";
import { Badge, buttonClass, Card, CardHeader, Kpi } from "@/components/ui";
import { withTenant, sequential } from "@/db";
import { deviceCommands, deviceEvents, devices, deviceUsers, employees, punches, sites } from "@/db/schema";
import { deviceHealth, healthLabel, healthTone } from "@/lib/devices";
import { fmtAgo, fmtTime, startOfToday } from "@/lib/format";
import { todaysPunches } from "@/lib/queries";
import { requireRole } from "@/lib/session";
import { opLabel, SAFE_COMMANDS, type SafeCommand } from "@/lib/zk/protocol";
import { mapTerminalUser, queueCommand } from "../actions";

export const metadata = { title: "Terminal" };

const commandTone = { pending: "neutral", sent: "info", done: "success", failed: "danger" } as const;

export default async function DevicePage({ params }: PageProps<"/devices/[id]">) {
  const { id } = await params;
  const { active } = await requireRole("admin");
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const since = startOfToday();

  const data = await withTenant(active.tenantId, async (tx) => {
    const [row] = await tx.select({ d: devices, site: sites.name }).from(devices).leftJoin(sites, eq(sites.id, devices.siteId)).where(eq(devices.id, id));
    if (!row) return null;
    const [recent, terminalUsers, staff, commands, events, [today]] = await sequential([
      todaysPunches(tx, new Date(0), { limit: 15, deviceId: id }),
      tx.select().from(deviceUsers).where(eq(deviceUsers.deviceId, id)).orderBy(asc(deviceUsers.pin)),
      tx.select({ id: employees.id, firstName: employees.firstName, lastName: employees.lastName, code: employees.code }).from(employees).orderBy(employees.lastName),
      tx.select().from(deviceCommands).where(eq(deviceCommands.deviceId, id)).orderBy(desc(deviceCommands.createdAt)).limit(8),
      tx.select().from(deviceEvents).where(eq(deviceEvents.deviceId, id)).orderBy(desc(deviceEvents.occurredAt)).limit(12),
      tx.select({ n: count() }).from(punches).where(and(eq(punches.deviceId, id), gte(punches.punchedAt, since))),
    ]);
    return { ...row, recent, terminalUsers, staff, commands, events, todayCount: today.n };
  });
  if (!data) notFound();

  const { d } = data;
  const health = deviceHealth(d.status, d.lastSeenAt);
  const lastCheck = data.commands.find((c) => c.command.startsWith("VERIFY SUM") && c.status === "done");
  const terminalSum = lastCheck?.result?.AttlogSum;
  const unmapped = data.terminalUsers.filter((u) => !u.employeeId).length;

  return (
    <>
      <Link href="/devices" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Terminals
      </Link>
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{d.name}</h1>
            <Badge tone={healthTone[health]}>{healthLabel[health]}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted">
            <span className="font-mono">{d.serialNumber}</span> · {data.site ?? "No site"} · {d.connection === "push" ? "Direct PUSH" : "BioTime Cloud"}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-4">
        <Kpi label="Last seen" value={fmtAgo(d.lastSeenAt)} foot={d.lastIp ? `From ${d.lastIp}` : "No connection yet"} />
        <Kpi label="Punches today" value={data.todayCount} foot={terminalSum !== undefined ? `Terminal reports ${terminalSum} · ${Number(terminalSum) === data.todayCount ? "matches" : "check uploads"}` : "Run a count check to compare"} />
        <Kpi label="People on terminal" value={d.info.users ?? data.terminalUsers.length} foot={unmapped ? <Badge tone="warning">{unmapped} not linked to an employee</Badge> : "All linked"} />
        <Kpi label="Enrolled faces / fingerprints" value={`${d.info.faces ?? "—"} / ${d.info.fingerprints ?? "—"}`} foot="Counts only — templates stay on the terminal" />
      </div>

      <div className="mt-6 grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-6">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader title="Latest punches from this terminal" />
            <PunchTable rows={data.recent} empty="No punches received yet." />
          </Card>

          <Card>
            <CardHeader title="People enrolled on this terminal" />
            <p className="px-5 pt-3 text-sm text-muted">Link each terminal PIN to an employee. This never changes anything on the terminal.</p>
            <table className="mt-2 w-full text-sm">
              <tbody>
                {data.terminalUsers.map((u) => (
                  <tr key={u.id} className="border-t border-line">
                    <td className="w-20 px-5 py-2.5 font-mono text-xs">{u.pin}</td>
                    <td className="px-3 py-2.5">{u.name ?? <span className="text-muted">No name on terminal</span>}</td>
                    <td className="px-5 py-2">
                      <form action={mapTerminalUser.bind(null, u.id)} className="flex items-center justify-end gap-2">
                        <select name="employeeId" defaultValue={u.employeeId ?? ""} className="h-9 rounded-lg border border-line bg-white px-2 text-sm">
                          <option value="">Not linked</option>
                          {data.staff.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.firstName} {s.lastName} · {s.code}
                            </option>
                          ))}
                        </select>
                        <button className={`${buttonClass.secondary} h-9`}>Save</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>

        <div className="grid content-start gap-6">
          <Card>
            <CardHeader title="Commands" />
            <div className="grid gap-2 p-5">
              {(Object.keys(SAFE_COMMANDS) as SafeCommand[]).map((k) => (
                <form key={k} action={queueCommand.bind(null, d.id, k)}>
                  <button className={`${buttonClass.secondary} w-full justify-start`}>{SAFE_COMMANDS[k].label}</button>
                </form>
              ))}
              <form action={queueCommand.bind(null, d.id, "verify_today")}>
                <button className={`${buttonClass.secondary} w-full justify-start`}>Check today&apos;s punch count</button>
              </form>
              <p className="pt-1 text-xs text-muted">The terminal picks commands up on its next check-in (about 10 seconds). Deleting data on terminals isn&apos;t possible from ShiftNovi.</p>
            </div>
            {data.commands.length > 0 && (
              <ul className="border-t border-line">
                {data.commands.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 border-b border-line px-5 py-2.5 text-sm last:border-0">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs">{c.command}</p>
                      <p className="text-xs text-muted">
                        {fmtAgo(c.createdAt)}
                        {c.result?.AttlogSum !== undefined ? ` · terminal has ${c.result.AttlogSum} punches` : ""}
                      </p>
                    </div>
                    <Badge tone={commandTone[c.status]}>{c.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Terminal event log" />
            {data.events.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-muted">No events reported yet.</p>
            ) : (
              <ul>
                {data.events.map((e) => (
                  <li key={e.id} className="flex items-start gap-3 border-b border-line px-5 py-3 text-sm last:border-0">
                    {e.security ? <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger" /> : <span className="mt-1.5 size-2 shrink-0 rounded-full bg-line" />}
                    <div className="min-w-0 flex-1">
                      <p className={e.security ? "font-medium text-danger" : "font-medium"}>{opLabel(e.opCode)}</p>
                      <p className="text-xs text-muted">
                        {fmtTime(e.occurredAt)} · {fmtAgo(e.occurredAt)}
                        {e.operator && e.operator !== "0" ? ` · by terminal user ${e.operator}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
