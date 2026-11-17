// Removes punch coordinates older than each workspace's retention period (S2). The punch, its time and the
// on-site result are kept. Run daily from cron in production:  pnpm purge:locations
import { config } from "dotenv";
import { and, eq, isNotNull, lt, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { punches, tenants } from "../src/db/schema";
import { locationSettings } from "../src/lib/settings";

config({ path: ".env.local" });

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);
  await db.transaction(async (tx) => {
    // A maintenance job across workspaces, so it bypasses row-level security for this transaction only.
    await tx.execute(sql`select set_config('app.bypass_rls', 'on', true)`);
    const all = await tx.select({ id: tenants.id, name: tenants.name, s: tenants.locationSettings }).from(tenants);
    for (const t of all) {
      const days = locationSettings(t.s).retentionDays;
      const cutoff = new Date(Date.now() - days * 86400_000);
      const cleared = await tx
        .update(punches)
        .set({ latitude: null, longitude: null, accuracyM: null })
        .where(and(eq(punches.tenantId, t.id), isNotNull(punches.latitude), lt(punches.punchedAt, cutoff)))
        .returning({ id: punches.id });
      console.log(`${t.name}: keep ${days} days, cleared coordinates on ${cleared.length} punches`);
    }
  });
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
