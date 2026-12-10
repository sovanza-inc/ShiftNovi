// Removes punch coordinates older than each workspace's retention period (S2). The punch, its time and the
// on-site result are kept. Run daily from cron in production:  pnpm purge:locations
// (or call GET /api/cron/purge-locations with the CRON_SECRET; see HANDOVER.md).
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { runPurgeLocations } from "../src/lib/jobs/purge-locations";

config({ path: ".env.local" });

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);
  await db.transaction(async (tx) => {
    // A maintenance job across workspaces, so it bypasses row-level security for this transaction only.
    await tx.execute(sql`select set_config('app.bypass_rls', 'on', true)`);
    for (const line of await runPurgeLocations(tx as never)) console.log(line);
  });
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
