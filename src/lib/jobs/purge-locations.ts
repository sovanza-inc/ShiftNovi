import { and, eq, isNotNull, lt } from "drizzle-orm";
import type { Tx } from "@/db";
import { punches, tenants } from "@/db/schema";
import { locationSettings } from "@/lib/settings";

/**
 * Removes punch coordinates older than each workspace's retention period (S2). The punch, its time and the on-site
 * result are kept. Runs across workspaces, so call it inside `asSystem`. Returns one line per workspace.
 */
export async function runPurgeLocations(tx: Tx) {
  const lines: string[] = [];
  const all = await tx.select({ id: tenants.id, name: tenants.name, s: tenants.locationSettings }).from(tenants);
  for (const t of all) {
    const days = locationSettings(t.s).retentionDays;
    const cutoff = new Date(Date.now() - days * 86400_000);
    const cleared = await tx
      .update(punches)
      .set({ latitude: null, longitude: null, accuracyM: null })
      .where(and(eq(punches.tenantId, t.id), isNotNull(punches.latitude), lt(punches.punchedAt, cutoff)))
      .returning({ id: punches.id });
    lines.push(`${t.name}: keep ${days} days, cleared coordinates on ${cleared.length} punches`);
  }
  return lines;
}
