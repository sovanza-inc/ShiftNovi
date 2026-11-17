"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { asSystem, withTenant } from "@/db";
import { auditLog, deviceCommands, devices, deviceUsers, employees, punches, sites, unknownDevices } from "@/db/schema";
import { newCommandCode, SAFE_COMMANDS, type SafeCommand, verifySumCommand } from "@/lib/zk/protocol";
import { requireRole } from "@/lib/auth/session";

export type FormState = { error?: string; ok?: string };

const addSchema = z.object({
  serialNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6,32}$/, "Serial numbers are 6–32 letters and digits, as printed on the terminal."),
  name: z.string().trim().min(2, "Give the terminal a name, e.g. Head Office · Front gate.").max(80),
  siteId: z.string().uuid("Choose a site."),
});

/** W6c / DV2: register a Direct PUSH terminal by serial number. */
export async function addDevice(_prev: FormState, form: FormData): Promise<FormState> {
  const { user, active } = await requireRole("admin");
  const parsed = addSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { serialNumber, name, siteId } = parsed.data;

  // Serial numbers are global: one terminal reports to one workspace only (AS3).
  const taken = await asSystem((tx) => tx.select({ id: devices.id }).from(devices).where(eq(devices.serialNumber, serialNumber)).limit(1));
  if (taken.length) return { error: `${serialNumber} is already registered to an organisation. Contact support if this terminal belongs to you.` };

  const id = await withTenant(active.tenantId, async (tx) => {
    const [site] = await tx.select({ id: sites.id }).from(sites).where(eq(sites.id, siteId));
    if (!site) return null;
    const [d] = await tx.insert(devices).values({ tenantId: active.tenantId, siteId, serialNumber, name, connection: "push", status: "pending" }).returning({ id: devices.id });
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "device.add", entity: "device", entityId: d.id, meta: { serialNumber } });
    return d.id;
  });
  if (!id) return { error: "Choose a site." };
  await asSystem((tx) => tx.delete(unknownDevices).where(eq(unknownDevices.serialNumber, serialNumber)));
  redirect(`/devices/${id}`);
}

/** DV5: queue one of the safe commands; the terminal collects it on its next poll (≈10 s). */
export async function queueCommand(deviceId: string, kind: SafeCommand | "verify_today") {
  const { user, active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    const [device] = await tx.select({ id: devices.id }).from(devices).where(eq(devices.id, deviceId));
    if (!device) return;
    let command: string;
    if (kind === "verify_today") {
      const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date());
      command = verifySumCommand(`${day} 00:00:00`, `${day} 23:59:59`);
    } else {
      command = SAFE_COMMANDS[kind].command;
      // CHECK makes the terminal re-read its stamps; resetting ours to 0 asks for every punch again (§12.3.1).
      if (kind === "reupload_all") await tx.update(devices).set({ attlogStamp: "0" }).where(eq(devices.id, deviceId));
    }
    await tx.insert(deviceCommands).values({ tenantId: active.tenantId, deviceId, code: newCommandCode(), command, requestedBy: user.id });
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "device.command", entity: "device", entityId: deviceId, meta: { command } });
  });
  revalidatePath(`/devices/${deviceId}`);
}

/** E4: link a terminal PIN to an employee. Earlier unmapped punches from that PIN are linked too. */
export async function mapTerminalUser(deviceUserId: string, form: FormData) {
  const { user, active } = await requireRole("admin");
  const employeeId = String(form.get("employeeId") ?? "") || null;
  await withTenant(active.tenantId, async (tx) => {
    const [du] = await tx.select().from(deviceUsers).where(eq(deviceUsers.id, deviceUserId));
    if (!du) return;
    if (employeeId) {
      const [emp] = await tx.select({ id: employees.id }).from(employees).where(eq(employees.id, employeeId));
      if (!emp) return;
    }
    await tx.update(deviceUsers).set({ employeeId }).where(eq(deviceUsers.id, deviceUserId));
    if (employeeId) {
      await tx
        .update(punches)
        .set({ employeeId })
        .where(and(eq(punches.deviceId, du.deviceId), eq(punches.devicePin, du.pin), isNull(punches.employeeId)));
    }
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "device_user.map", entity: "device_user", entityId: deviceUserId, meta: { pin: du.pin, employeeId } });
    revalidatePath(`/devices/${du.deviceId}`);
  });
}
