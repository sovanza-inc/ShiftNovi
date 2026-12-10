import { sql } from "drizzle-orm";
import type { Tx } from "@/db";
import { applyDueRates } from "@/lib/people/rates-apply";

/** Brings every workspace's current pay rates up to date: scheduled rate changes take effect on their day. Call inside `asSystem`. */
export async function runApplyPayRates(tx: Tx) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date());
  await applyDueRates(tx, day);
  const [{ n }] = (await tx.execute(sql`select count(*)::int as n from pay_rate_changes where effective_from <= ${day}::date`)).rows as { n: number }[];
  return [`Pay rates up to date as at ${day} (${n} rate changes in force or past)`];
}
