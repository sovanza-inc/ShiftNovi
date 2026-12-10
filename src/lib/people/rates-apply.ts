import { sql } from "drizzle-orm";
import type { Tx } from "@/db";

/** Bring every person's current rate up to date: a scheduled change takes effect on its day. Cheap and idempotent. */
export async function applyDueRates(tx: Tx, today: string) {
  await tx.execute(sql`
    update employees e set hourly_rate = r.rate
    from (
      select distinct on (employee_id) employee_id, hourly_rate as rate
      from pay_rate_changes where effective_from <= ${today}::date
      order by employee_id, effective_from desc
    ) r
    where e.id = r.employee_id and e.hourly_rate is distinct from r.rate`);
}
