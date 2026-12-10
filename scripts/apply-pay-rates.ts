// Brings pay rates up to date: a scheduled rate change takes effect on its day. Run daily from cron:  pnpm pay:rates
// (or call GET /api/cron/apply-pay-rates with the CRON_SECRET; see HANDOVER.md). Pages also do this when they load.
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { runApplyPayRates } from "../src/lib/jobs/apply-pay-rates";

config({ path: ".env.local" });

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);
  await db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.bypass_rls', 'on', true)`);
    for (const line of await runApplyPayRates(tx as never)) console.log(line);
  });
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
