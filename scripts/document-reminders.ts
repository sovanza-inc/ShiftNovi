// Document expiry reminders (D7): 90, 60, 30, 14 and 7 days before, on the day, and once overdue.
// Each document gets at most one reminder per threshold. Run daily from cron in production:  pnpm docs:reminders
// (or call GET /api/cron/document-reminders with the CRON_SECRET; see HANDOVER.md).
// Reminders go to the in-app bell; email delivery follows once an email provider is connected.
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { runDocumentReminders } from "../src/lib/jobs/document-reminders";

config({ path: ".env.local" });

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);
  await db.transaction(async (tx) => {
    // A maintenance job across workspaces, so it bypasses row-level security for this transaction only.
    await tx.execute(sql`select set_config('app.bypass_rls', 'on', true)`);
    for (const line of await runDocumentReminders(tx as never)) console.log(line);
  });
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
