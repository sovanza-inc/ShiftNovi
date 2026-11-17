import { count, eq, gte } from "drizzle-orm";
import { CircleHelp, Monitor } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { Badge, buttonClass, Card, cn, EmptyState, PageHeader } from "@/components/ui";
import { asSystem, sequential, withTenant } from "@/db";
import { devices, punches, sites } from "@/db/schema";
import { deviceHealth, healthLabel, healthTone } from "@/lib/attendance/devices";
import { fmtAgo } from "@/lib/format";
import { recentUnknownDevices } from "@/lib/attendance/queries";
import { requireRole } from "@/lib/auth/session";
import { AddDeviceForm } from "./add-device-form";
import { startOfToday } from "@/lib/dates";

export const metadata = { title: "Devices" };

/** Figma DV2: terminals with live status, last check-in and today's punch count. */
export default async function DevicesPage({ searchParams }: PageProps<"/devices">) {
  const { active } = await requireRole("admin");
  const since = startOfToday();
  const [rows, siteRows, todayCounts] = await withTenant(active.tenantId, (tx) =>
    sequential([
      tx.select({ d: devices, site: sites.name }).from(devices).leftJoin(sites, eq(sites.id, devices.siteId)).orderBy(devices.name),
      tx.select({ id: sites.id, name: sites.name }).from(sites).orderBy(sites.name),
      tx.select({ deviceId: punches.deviceId, n: count() }).from(punches).where(gte(punches.punchedAt, since)).groupBy(punches.deviceId),
    ]),
  );
  const unknown = await asSystem((tx) => recentUnknownDevices(tx));
  const sp = await searchParams;
  const prefill = typeof sp.sn === "string" ? sp.sn : undefined;
  const adding = Boolean(prefill) || sp.add === "1" || rows.length === 0;
  const host = (await headers()).get("host") ?? "your-shiftnovi-server";
  const [serverHost, serverPort = "443"] = host.split(":");
  const today = new Map(todayCounts.map((c) => [c.deviceId, c.n]));

  return (
    <>
      <PageHeader
        title="Attendance terminals"
        meta="Direct PUSH · Live connection and attendance evidence."
        actions={
          <>
            <Link href="#unknown" className={buttonClass.secondary}>
              Unknown devices{unknown.length ? ` (${unknown.length})` : ""}
            </Link>
            <Link href="/devices?add=1" className={buttonClass.primary}>
              Add terminal
            </Link>
          </>
        }
      />

      {adding && (
        <Card className="mb-6">
          <div className="px-5 pt-4 text-[15px] font-semibold">Add a terminal</div>
          <AddDeviceForm sites={siteRows} serial={prefill} />
          <div className="flex gap-3 border-t border-line bg-canvas/50 px-5 py-4 text-xs leading-5 text-ink/80">
            <CircleHelp className="mt-0.5 size-4 shrink-0 text-primary" />
            <p>
              On the terminal open <b>Menu → Comm. → Cloud Server Setting</b>, set server address <b className="font-mono">{serverHost}</b>, port <b className="font-mono">{serverPort}</b>, and turn on{" "}
              <b>HTTPS</b> in production. It connects within a minute and shows as online below.
            </p>
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={<Monitor className="size-5" />} title="No terminals yet" detail="Add a ZKTeco terminal by its serial number to start receiving punches." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead>
                <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                  <th className="h-8 px-4 font-medium">Terminal</th>
                  <th className="px-3 font-medium">Serial number</th>
                  <th className="px-3 font-medium">Site / model</th>
                  <th className="px-3 font-medium">Status</th>
                  <th className="px-3 font-medium">Last seen</th>
                  <th className="px-3 font-medium">Today</th>
                  <th className="px-4 font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ d, site }) => {
                  const health = deviceHealth(d.status, d.lastSeenAt);
                  return (
                    <tr key={d.id} className="h-12 border-b border-line-soft">
                      <td className="px-4 text-[13px] font-medium text-ink">{d.name.split(" · ").at(-1)}</td>
                      <td className="px-3 font-mono text-[11px] text-ink">{d.serialNumber}</td>
                      <td className="px-3 text-ink">{[site, d.model].filter(Boolean).join(" · ") || "Connection pending"}</td>
                      <td className="px-3">
                        <Badge tone={healthTone[health]}>{health === "pending" ? "Pending" : healthLabel[health]}</Badge>
                      </td>
                      <td className="px-3 text-subtle">{fmtAgo(d.lastSeenAt)}</td>
                      <td className="px-3 text-ink">{today.get(d.id) ?? 0}</td>
                      <td className="px-4">
                        <Link href={`/devices/${d.id}`} className={cn(buttonClass.secondary, "h-8 px-3 text-xs")}>
                          View device
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex h-10 items-center px-4 text-[11px] text-subtle">
          {rows.length} record{rows.length === 1 ? "" : "s"}
          <span className="flex-1" />
          Updated just now
        </div>
      </Card>

      {unknown.length > 0 && (
        <Card id="unknown" className="mt-6 scroll-mt-20">
          <div className="px-5 pt-4 text-[15px] font-semibold">Unknown terminals trying to connect</div>
          <p className="px-5 pt-1 text-xs text-subtle">These serial numbers called this server but aren&apos;t registered. Their punches are refused until a workspace adds them.</p>
          <ul className="mt-3">
            {unknown.map((u) => (
              <li key={u.serialNumber} className="flex items-center justify-between border-t border-line-soft px-5 py-3 text-xs">
                <span>
                  <span className="font-mono text-ink">{u.serialNumber}</span>
                  <span className="mt-0.5 block text-[11px] text-subtle">
                    {u.attempts} attempt{u.attempts === 1 ? "" : "s"} · last {fmtAgo(u.lastSeenAt)}
                    {u.lastIp ? ` · from ${u.lastIp}` : ""}
                  </span>
                </span>
                <Link href={`/devices?sn=${encodeURIComponent(u.serialNumber)}`} className={cn(buttonClass.secondary, "h-8 px-3 text-xs")}>
                  Register device
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="mt-6 p-5">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
          <CircleHelp className="size-5" strokeWidth={1.75} /> Device evidence is preserved
        </p>
        <p className="mt-2 text-xs leading-5 text-subtle">Attendance records include source, serial number and verification evidence. Biometric templates and punch photos are not stored.</p>
      </Card>
    </>
  );
}
