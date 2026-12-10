import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { Tx } from "@/db";
import { documents, employees, memberships, notifications, tenants } from "@/db/schema";
import { dueReminder, reminderText } from "@/lib/documents/rules";

/**
 * Document expiry reminders (D7): 90, 60, 30, 14 and 7 days before, on the day, and once overdue. Each document gets at
 * most one reminder per threshold. Runs across workspaces, so call it inside `asSystem`. Returns one line per workspace.
 */
export async function runDocumentReminders(tx: Tx) {
  const lines: string[] = [];
  const all = await tx.select({ id: tenants.id, name: tenants.name, tz: tenants.timezone }).from(tenants);
  for (const t of all) {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: t.tz }).format(new Date());
    const docs = await tx
      .select({ d: documents, first: employees.firstName, last: employees.lastName, personUser: employees.userId, managerId: employees.managerId })
      .from(documents)
      .innerJoin(employees, eq(employees.id, documents.employeeId))
      .where(and(eq(documents.tenantId, t.id), isNull(documents.archivedAt), isNotNull(documents.expiryDate)));
    const admins = (
      await tx
        .select({ id: memberships.userId })
        .from(memberships)
        .where(and(eq(memberships.tenantId, t.id), eq(memberships.role, "admin")))
    ).map((r) => r.id);
    const managerIds = [...new Set(docs.map((r) => r.managerId).filter(Boolean))] as string[];
    const managerUsers = new Map(
      managerIds.length ? (await tx.select({ id: employees.id, userId: employees.userId }).from(employees).where(inArray(employees.id, managerIds))).map((m) => [m.id, m.userId]) : [],
    );

    let sent = 0;
    for (const { d, first, last, personUser, managerId } of docs) {
      const threshold = dueReminder(d.expiryDate, today, d.remindersSent);
      if (threshold === null) continue;
      const who = `${first} ${last}`;
      const recipients = new Set(admins);
      if (!d.confidential) {
        const mgr = managerId ? managerUsers.get(managerId) : null;
        if (mgr) recipients.add(mgr);
        if (d.employeeVisible && personUser) recipients.add(personUser);
      }
      const rows = [...recipients].map((userId) => ({
        tenantId: t.id,
        userId,
        kind: "account" as const,
        title: userId === personUser ? `Your ${d.name} ${reminderText(threshold)}` : `${who}'s ${d.name} ${reminderText(threshold)}`,
        detail: `Expiry date ${d.expiryDate}. Upload the renewed document to keep records current.`,
        href: userId === personUser ? "/me/documents" : `/people/${d.employeeId}/documents?doc=${d.id}`,
      }));
      if (rows.length) await tx.insert(notifications).values(rows);
      await tx
        .update(documents)
        .set({ remindersSent: [...d.remindersSent, threshold] })
        .where(eq(documents.id, d.id));
      sent += rows.length;
    }
    lines.push(`${t.name}: ${docs.length} documents with expiry, ${sent} reminders sent`);
  }
  return lines;
}
