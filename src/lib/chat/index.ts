import "server-only";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { Tx } from "@/db";
import { conversationMembers, conversations, employees, memberships, messageAttachments, messages, teams, tenants, users } from "@/db/schema";
import { notify } from "@/lib/notifications";
import { type ConversationKind, isUnread, preview, type Role, withPolicy } from "./rules";

export * from "./rules";

export async function messagingPolicy(tx: Tx, tenantId: string) {
  const [t] = await tx.select({ p: tenants.messagingPolicy }).from(tenants).where(eq(tenants.id, tenantId));
  return withPolicy(t?.p);
}

export type Person = { userId: string; name: string; role: Role };

/** People who can be messaged: everyone in the workspace but the sender, optionally only managers and admins. */
export async function people(tx: Tx, selfUserId: string, onlyManagers = false): Promise<Person[]> {
  const rows = await tx
    .select({ userId: users.id, name: users.name, role: memberships.role })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(ne(memberships.userId, selfUserId))
    .orderBy(asc(users.name));
  return onlyManagers ? rows.filter((r) => r.role !== "employee") : rows;
}

export async function roleOf(tx: Tx, userId: string): Promise<Role | null> {
  const [m] = await tx.select({ role: memberships.role }).from(memberships).where(eq(memberships.userId, userId));
  return m?.role ?? null;
}

/** How many of my conversations have something I haven't read (for the sidebar). */
export async function unreadConversations(tx: Tx, userId: string) {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(conversationMembers)
    .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
    .where(and(eq(conversationMembers.userId, userId), sql`(${conversationMembers.lastReadAt} is null or ${conversations.lastMessageAt} > ${conversationMembers.lastReadAt})`));
  return row?.n ?? 0;
}

/** Conversations I'm in, newest first, with a one-line preview and whether anything is unread. */
export async function listConversations(tx: Tx, userId: string) {
  const mine = await tx
    .select({ c: conversations, lastReadAt: conversationMembers.lastReadAt, teamName: teams.name })
    .from(conversationMembers)
    .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
    .leftJoin(teams, eq(teams.id, conversations.teamId))
    .where(eq(conversationMembers.userId, userId))
    .orderBy(desc(conversations.lastMessageAt))
    .limit(100);
  if (!mine.length) return [];
  const ids = mine.map((m) => m.c.id);
  const last = await tx
    .selectDistinctOn([messages.conversationId], { conversationId: messages.conversationId, body: messages.body, sender: messages.senderUserId })
    .from(messages)
    .where(inArray(messages.conversationId, ids))
    .orderBy(messages.conversationId, desc(messages.createdAt));
  const directIds = mine.filter((m) => m.c.kind === "direct").map((m) => m.c.id);
  const others = directIds.length
    ? await tx
        .select({ conversationId: conversationMembers.conversationId, name: users.name })
        .from(conversationMembers)
        .innerJoin(users, eq(users.id, conversationMembers.userId))
        .where(and(inArray(conversationMembers.conversationId, directIds), ne(conversationMembers.userId, userId)))
    : [];
  return mine.map(({ c, lastReadAt, teamName }) => ({
    id: c.id,
    kind: c.kind as ConversationKind,
    title: c.kind === "direct" ? (others.find((o) => o.conversationId === c.id)?.name ?? "Direct message") : c.kind === "team" ? `${teamName ?? "Team"} team` : (c.title ?? "Announcement"),
    preview: preview(last.find((l) => l.conversationId === c.id)?.body ?? ""),
    lastMessageAt: c.lastMessageAt,
    unread: isUnread(c.lastMessageAt, lastReadAt),
  }));
}
export type ConversationRow = Awaited<ReturnType<typeof listConversations>>[number];

/** A conversation and its messages, only if I'm a member. Marks it read. */
export async function openThread(tx: Tx, conversationId: string, userId: string) {
  const [m] = await tx
    .select({ c: conversations, teamName: teams.name })
    .from(conversationMembers)
    .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
    .leftJoin(teams, eq(teams.id, conversations.teamId))
    .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, userId)));
  if (!m) return null;
  const rows = await tx
    .select({ id: messages.id, body: messages.body, at: messages.createdAt, senderId: messages.senderUserId, sender: users.name })
    .from(messages)
    .leftJoin(users, eq(users.id, messages.senderUserId))
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.createdAt))
    .limit(500);
  const files = rows.length ? await tx.select({ id: messageAttachments.id, messageId: messageAttachments.messageId, name: messageAttachments.name }).from(messageAttachments).where(inArray(messageAttachments.messageId, rows.map((r) => r.id))) : [];
  const msgs = rows.map((r) => ({ ...r, attachments: files.filter((f) => f.messageId === r.id).map((f) => ({ id: f.id, name: f.name })) }));
  const members = await tx
    .select({ userId: conversationMembers.userId, name: users.name, lastReadAt: conversationMembers.lastReadAt })
    .from(conversationMembers)
    .innerJoin(users, eq(users.id, conversationMembers.userId))
    .where(eq(conversationMembers.conversationId, conversationId));
  await tx
    .update(conversationMembers)
    .set({ lastReadAt: new Date() })
    .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, userId)));
  const other = members.find((x) => x.userId !== userId);
  const title = m.c.kind === "direct" ? (other?.name ?? "Direct message") : m.c.kind === "team" ? `${m.teamName ?? "Team"} team` : (m.c.title ?? "Announcement");
  return { kind: m.c.kind as ConversationKind, title, messages: msgs, members, createdBy: m.c.createdBy };
}

/** Add a message, move the conversation to the top, mark it read for the sender and notify everyone else. */
export async function addMessage(tx: Tx, tenantId: string, c: { id: string; title: string }, senderUserId: string, senderName: string, body: string) {
  const now = new Date();
  const [msg] = await tx.insert(messages).values({ tenantId, conversationId: c.id, senderUserId, body }).returning({ id: messages.id });
  await tx.update(conversations).set({ lastMessageAt: now }).where(eq(conversations.id, c.id));
  await tx
    .update(conversationMembers)
    .set({ lastReadAt: now })
    .where(and(eq(conversationMembers.conversationId, c.id), eq(conversationMembers.userId, senderUserId)));
  const rest = await tx
    .select({ userId: conversationMembers.userId, role: memberships.role })
    .from(conversationMembers)
    .innerJoin(memberships, eq(memberships.userId, conversationMembers.userId))
    .where(and(eq(conversationMembers.conversationId, c.id), ne(conversationMembers.userId, senderUserId)));
  for (const staff of [true, false]) {
    const ids = rest.filter((r) => (r.role === "employee") === staff).map((r) => r.userId);
    if (ids.length)
      await notify(tx, tenantId, { userIds: ids }, { kind: "account", title: `${senderName}: ${c.title}`, detail: preview(body, 140), href: staff ? `/me/messages/${c.id}` : `/messaging/${c.id}` });
  }
  return msg.id;
}

/** Active people in a team who have a login. */
export async function teamUserIds(tx: Tx, teamId: string) {
  const rows = await tx
    .select({ id: employees.userId })
    .from(employees)
    .where(and(eq(employees.teamId, teamId), eq(employees.status, "active")));
  return rows.map((r) => r.id).filter((x): x is string => Boolean(x));
}
