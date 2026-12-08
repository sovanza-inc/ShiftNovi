import "server-only";
import { and, asc, desc, eq, gte, inArray, lte, type SQL } from "drizzle-orm";
import type { Tx } from "@/db";
import { employees, expenseAttachments, expenseCategories, expenseClaims, users } from "@/db/schema";
import { STANDARD_CATEGORIES, type ClaimStatus } from "./rules";

export * from "./rules";

/** The workspace's categories, creating the standard ones the first time. */
export async function ensureExpenseCategories(tx: Tx, tenantId: string) {
  let rows = await tx.select().from(expenseCategories).orderBy(asc(expenseCategories.sortOrder), asc(expenseCategories.name));
  if (!rows.length) {
    rows = await tx
      .insert(expenseCategories)
      .values(STANDARD_CATEGORIES.map((name, i) => ({ tenantId, name, builtIn: true, sortOrder: i + 1 })))
      .onConflictDoNothing()
      .returning();
    if (!rows.length) rows = await tx.select().from(expenseCategories).orderBy(asc(expenseCategories.sortOrder), asc(expenseCategories.name));
  }
  return rows;
}

export type ClaimFilters = { employeeId?: string; status?: ClaimStatus; from?: string; to?: string };

/** Claims with the person, category and number of receipts, newest first (up to 500). */
export async function listClaims(tx: Tx, f: ClaimFilters = {}) {
  const where: SQL[] = [];
  if (f.employeeId) where.push(eq(expenseClaims.employeeId, f.employeeId));
  if (f.status) where.push(eq(expenseClaims.status, f.status));
  if (f.from) where.push(gte(expenseClaims.spentOn, f.from));
  if (f.to) where.push(lte(expenseClaims.spentOn, f.to));
  const rows = await tx
    .select({ c: expenseClaims, first: employees.firstName, last: employees.lastName, category: expenseCategories.name })
    .from(expenseClaims)
    .innerJoin(employees, eq(employees.id, expenseClaims.employeeId))
    .innerJoin(expenseCategories, eq(expenseCategories.id, expenseClaims.categoryId))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(expenseClaims.spentOn), desc(expenseClaims.createdAt))
    .limit(500);
  const ids = rows.map((r) => r.c.id);
  const receipts = ids.length ? await tx.select({ claimId: expenseAttachments.claimId }).from(expenseAttachments).where(inArray(expenseAttachments.claimId, ids)) : [];
  const count = new Map<string, number>();
  for (const r of receipts) count.set(r.claimId, (count.get(r.claimId) ?? 0) + 1);
  return rows.map(({ c, ...x }) => ({ ...c, ...x, person: `${x.first} ${x.last}`, receipts: count.get(c.id) ?? 0 }));
}
export type ClaimRow = Awaited<ReturnType<typeof listClaims>>[number];

/** One claim with its person, category, decider and receipts. */
export async function loadClaim(tx: Tx, id: string) {
  const [row] = await tx
    .select({ c: expenseClaims, first: employees.firstName, last: employees.lastName, userId: employees.userId, category: expenseCategories.name, decider: users.name })
    .from(expenseClaims)
    .innerJoin(employees, eq(employees.id, expenseClaims.employeeId))
    .innerJoin(expenseCategories, eq(expenseCategories.id, expenseClaims.categoryId))
    .leftJoin(users, eq(users.id, expenseClaims.decidedBy))
    .where(eq(expenseClaims.id, id));
  if (!row) return null;
  const attachments = await tx
    .select({ id: expenseAttachments.id, name: expenseAttachments.name })
    .from(expenseAttachments)
    .where(eq(expenseAttachments.claimId, id))
    .orderBy(asc(expenseAttachments.createdAt));
  return { ...row, attachments };
}
