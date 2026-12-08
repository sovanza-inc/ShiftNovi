import "server-only";
import { and, asc, gte, lte } from "drizzle-orm";
import type { Tx } from "@/db";
import { publicHolidays } from "@/db/schema";

export * from "./rules";

/** Holidays between two dates (inclusive, YYYY-MM-DD), oldest first. */
export function holidaysBetween(tx: Tx, from: string, to: string) {
  return tx
    .select({ id: publicHolidays.id, date: publicHolidays.date, name: publicHolidays.name, region: publicHolidays.region })
    .from(publicHolidays)
    .where(and(gte(publicHolidays.date, from), lte(publicHolidays.date, to)))
    .orderBy(asc(publicHolidays.date), asc(publicHolidays.name));
}
