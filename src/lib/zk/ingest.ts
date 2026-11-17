import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { asSystem, withTenant } from "@/db";
import { deviceCommands, deviceEvents, devices, deviceUsers, punches, sites, tenants, unknownDevices } from "@/db/schema";
import { notify } from "@/lib/notifications";
import { handshakeResponse, OP_CODES, parseAttlog, parseCommandReplies, parseInfo, parseOperlog, pushTimeZone } from "@/lib/zk/protocol";
import { DEFAULT_TZ, tzOffsetMinutes, zonedToUtc } from "@/lib/dates";

export type Caller = { serial: string; ip: string | null; pushVersion?: string | null };

type KnownDevice = { id: string; tenantId: string; name: string; siteId: string | null; serialNumber: string; status: string; attlogStamp: string; operlogStamp: string; tz: string };

/**
 * Resolve a terminal by serial number. Unknown serials are recorded for the "unknown terminals"
 * list (DV9) and get nothing back; blocked ones are refused. Every call counts as a heartbeat.
 */
async function resolve(caller: Caller, info?: Record<string, string> | null): Promise<KnownDevice | null> {
  return asSystem(async (tx) => {
    const [row] = await tx
      .select({ d: devices, siteTz: sites.timezone, tenantTz: tenants.timezone })
      .from(devices)
      .innerJoin(tenants, eq(tenants.id, devices.tenantId))
      .leftJoin(sites, eq(sites.id, devices.siteId))
      .where(eq(devices.serialNumber, caller.serial))
      .limit(1);

    if (!row) {
      await tx
        .insert(unknownDevices)
        .values({ serialNumber: caller.serial, lastIp: caller.ip, pushVersion: caller.pushVersion ?? null })
        .onConflictDoUpdate({
          target: unknownDevices.serialNumber,
          set: { lastSeenAt: new Date(), lastIp: caller.ip, attempts: sql`${unknownDevices.attempts} + 1` },
        });
      return null;
    }
    if (row.d.status === "blocked") return null;

    // A terminal that had gone quiet (no poll for 15 minutes) is back: tell the people who look after it.
    if (row.d.lastSeenAt && Date.now() - row.d.lastSeenAt.getTime() > 15 * 60_000)
      await notify(
        tx,
        row.d.tenantId,
        { roles: ["manager", "admin"] },
        {
          kind: "device",
          title: `${row.d.name} is back online`,
          detail: `Last contact ${Math.round((Date.now() - row.d.lastSeenAt.getTime()) / 60_000)} minutes ago. Queued punches upload now.`,
          href: `/devices/${row.d.id}`,
        },
      );

    await tx
      .update(devices)
      .set({
        lastSeenAt: new Date(),
        status: "online",
        lastIp: caller.ip ?? row.d.lastIp,
        ...(caller.pushVersion ? { pushVersion: caller.pushVersion } : {}),
        ...(info ? { info: { ...row.d.info, ...info }, firmware: info.firmware ?? row.d.firmware } : {}),
      })
      .where(eq(devices.id, row.d.id));

    return { ...row.d, tz: row.siteTz ?? row.tenantTz ?? DEFAULT_TZ };
  });
}

/** GET /iclock/cdata?options=all — initialization exchange (§5). */
export async function handshake(caller: Caller) {
  const device = await resolve(caller);
  if (!device) return null;
  return handshakeResponse({
    serial: device.serialNumber,
    attlogStamp: device.attlogStamp,
    operlogStamp: device.operlogStamp,
    timeZone: pushTimeZone(tzOffsetMinutes(new Date(), device.tz)),
  });
}

/** POST /iclock/cdata?table=ATTLOG — attendance records (§11.2). Returns how many lines were handled. */
export async function ingestAttlog(caller: Caller, body: string, stamp: string | null) {
  const device = await resolve(caller);
  if (!device) return null;
  const { records, rejected } = parseAttlog(body, device.tz);

  await withTenant(device.tenantId, async (tx) => {
    if (records.length) {
      // Map terminal PINs to employees; a PIN we haven't seen becomes an unmapped terminal user (E4).
      const pins = [...new Set(records.map((r) => r.pin))];
      await tx
        .insert(deviceUsers)
        .values(pins.map((pin) => ({ tenantId: device.tenantId, deviceId: device.id, pin })))
        .onConflictDoNothing();
      const mapped = await tx
        .select({ pin: deviceUsers.pin, employeeId: deviceUsers.employeeId })
        .from(deviceUsers)
        .where(and(eq(deviceUsers.deviceId, device.id), inArray(deviceUsers.pin, pins)));
      const employeeByPin = new Map(mapped.map((m) => [m.pin, m.employeeId]));

      // The same punch re-uploaded (CHECK, reconnect) hits the dedupe key and is skipped.
      await tx
        .insert(punches)
        .values(
          records.map((r) => ({
            tenantId: device.tenantId,
            employeeId: employeeByPin.get(r.pin) ?? null,
            deviceId: device.id,
            devicePin: r.pin,
            siteId: device.siteId,
            punchedAt: r.at,
            type: r.type,
            verifyMode: r.verifyMode,
            source: "terminal" as const,
            dedupeKey: `${device.serialNumber}:${r.pin}:${r.localTime}`,
            raw: r.raw,
          })),
        )
        .onConflictDoNothing();
    }
    if (stamp) await tx.update(devices).set({ attlogStamp: stamp }).where(eq(devices.id, device.id));
  });

  if (rejected.length) console.warn(`[iclock] ${caller.serial}: ${rejected.length} unreadable ATTLOG line(s)`, rejected.slice(0, 3));
  // Acknowledge every line, including unreadable ones, so the terminal doesn't resend them forever.
  return records.length + rejected.length;
}

/** POST /iclock/cdata?table=OPERLOG — user list and operation log; biometric templates are discarded. */
export async function ingestOperlog(caller: Caller, body: string, stamp: string | null) {
  const device = await resolve(caller);
  if (!device) return null;
  const lines = parseOperlog(body);

  await withTenant(device.tenantId, async (tx) => {
    for (const l of lines) {
      if (l.kind !== "user") continue;
      await tx
        .insert(deviceUsers)
        .values({ tenantId: device.tenantId, deviceId: device.id, pin: l.pin, name: l.name })
        .onConflictDoUpdate({ target: [deviceUsers.deviceId, deviceUsers.pin], set: { name: l.name } });
    }
    const events = lines.flatMap((l) => {
      if (l.kind !== "event") return [];
      const at = zonedToUtc(l.localTime, device.tz);
      if (!at) return [];
      return [
        {
          tenantId: device.tenantId,
          deviceId: device.id,
          opCode: l.opCode,
          operator: l.operator || null,
          occurredAt: at,
          values: l.values,
          security: Boolean(OP_CODES[l.opCode]?.security),
          dedupeKey: `${l.opCode}:${l.operator}:${l.localTime}`,
        },
      ];
    });
    if (events.length) {
      const added = await tx.insert(deviceEvents).values(events).onConflictDoNothing().returning({ opCode: deviceEvents.opCode, security: deviceEvents.security });
      for (const e of added.filter((x) => x.security))
        await notify(
          tx,
          device.tenantId,
          { roles: ["admin"] },
          { kind: "security", title: `Terminal security event · ${device.name}`, detail: OP_CODES[e.opCode]?.label ?? `Operation ${e.opCode}`, href: `/devices/${device.id}?tab=events` },
        );
    }
    if (stamp) await tx.update(devices).set({ operlogStamp: stamp }).where(eq(devices.id, device.id));
  });

  return lines.length;
}

/** POST /iclock/cdata?table=options — terminal pushes its settings (§8). */
export async function ingestOptions(caller: Caller, body: string) {
  const device = await resolve(caller);
  if (!device) return null;
  const options = Object.fromEntries(
    body
      .split(/[,\r\n]+/)
      .map((p) => p.trim())
      .filter((p) => p.includes("="))
      .map((p) => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]),
  );
  await withTenant(device.tenantId, (tx) =>
    tx
      .update(devices)
      .set({ options: sql`${devices.options} || ${JSON.stringify(options)}::jsonb` })
      .where(eq(devices.id, device.id)),
  );
  return Object.keys(options).length;
}

/** Any other table (ATTPHOTO, BIODATA, …): acknowledged so the terminal moves on, never stored. */
export async function acknowledgeOnly(caller: Caller) {
  return (await resolve(caller)) ? true : null;
}

/** GET /iclock/getrequest — heartbeat + optional INFO, hands out queued commands (§9, §12). */
export async function nextCommands(caller: Caller, info: string | null) {
  const device = await resolve(caller, parseInfo(info));
  if (!device) return null;
  return withTenant(device.tenantId, async (tx) => {
    const pending = await tx
      .select({ id: deviceCommands.id, code: deviceCommands.code, command: deviceCommands.command })
      .from(deviceCommands)
      .where(and(eq(deviceCommands.deviceId, device.id), eq(deviceCommands.status, "pending")))
      .orderBy(asc(deviceCommands.createdAt))
      .limit(10);
    if (!pending.length) return [];
    await tx
      .update(deviceCommands)
      .set({ status: "sent", sentAt: new Date() })
      .where(
        inArray(
          deviceCommands.id,
          pending.map((p) => p.id),
        ),
      );
    return pending.map((p) => `C:${p.code}:${p.command}`);
  });
}

/** POST /iclock/devicecmd — results of commands the terminal ran (§13). */
export async function recordCommandReplies(caller: Caller, body: string) {
  const device = await resolve(caller);
  if (!device) return null;
  const replies = parseCommandReplies(body);
  await withTenant(device.tenantId, async (tx) => {
    for (const r of replies) {
      await tx
        .update(deviceCommands)
        .set({
          status: r.returnCode >= 0 ? "done" : "failed",
          returnCode: Number.isNaN(r.returnCode) ? null : r.returnCode,
          result: r.fields,
          doneAt: new Date(),
        })
        .where(and(eq(deviceCommands.deviceId, device.id), eq(deviceCommands.code, r.id)));
    }
  });
  return replies.length;
}

/** GET /iclock/ping — keep-alive while the terminal is busy uploading (§10). */
export async function ping(caller: Caller) {
  return (await resolve(caller)) ? true : null;
}
