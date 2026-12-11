"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, conversationMembers, conversations, employees, messageAttachments, memberships, teams, tenants } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { addMessage, canSend, canStartDirect, directKey, isManager, messagingPolicy, parseAnnouncement, parseAudience, parseBody, parsePolicy, roleOf, teamKey, teamUserIds } from "@/lib/chat";
import { storeDocumentFile } from "@/lib/documents";
import { requireModule } from "@/lib/modules";

const MAX_FILES = 3;
const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const base = (isMgr: boolean) => (isMgr ? "/messaging" : "/me/messages");
const refresh = () => {
  revalidatePath("/messaging");
  revalidatePath("/me/messages");
};

/** Start (or continue) a direct message. The same two people always share one conversation. */
export async function startDirect(form: FormData) {
  const { user, active } = await requireRole("employee", "manager");
  await requireModule(active.tenantId, "messaging");
  const mgr = isManager(active.role);
  const to = str(form, "toUserId");
  const home = base(mgr);
  const body = parseBody(str(form, "body"));
  if ("error" in body) redirect(`${home}?error=${encodeURIComponent(body.error)}`);
  if (!/^[0-9a-f-]{36}$/.test(to) || to === user.id) redirect(`${home}?error=${encodeURIComponent("Choose who to message.")}`);

  const id = await withTenant(active.tenantId, async (tx) => {
    const policy = await messagingPolicy(tx, active.tenantId);
    const target = await roleOf(tx, to);
    if (!target || !canStartDirect(policy, active.role, target)) return null;
    const key = directKey(user.id, to);
    let [c] = await tx.select({ id: conversations.id }).from(conversations).where(eq(conversations.convKey, key));
    if (!c) {
      [c] = await tx.insert(conversations).values({ tenantId: active.tenantId, kind: "direct", convKey: key, createdBy: user.id }).returning({ id: conversations.id });
      await tx.insert(conversationMembers).values([user.id, to].map((u) => ({ tenantId: active.tenantId, conversationId: c.id, userId: u })));
    }
    await addMessage(tx, active.tenantId, { id: c.id, title: "New message" }, user.id, user.name, body.value);
    return c.id;
  });
  if (!id) redirect(`${home}?error=${encodeURIComponent("Your workspace's messaging policy doesn't let you message that person.")}`);
  refresh();
  redirect(`${home}/${id}`);
}

/** Reply in a conversation I'm in, if the policy allows me to send there. */
export async function postMessage(conversationId: string, form: FormData) {
  const { user, active } = await requireRole("employee", "manager");
  await requireModule(active.tenantId, "messaging");
  const home = base(isManager(active.role));
  const body = parseBody(str(form, "body"));
  if ("error" in body) redirect(`${home}/${conversationId}?error=${encodeURIComponent(body.error)}`);
  const attached = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (attached.length > MAX_FILES) redirect(`${home}/${conversationId}?error=${encodeURIComponent(`Attach up to ${MAX_FILES} files per message.`)}`);
  let fileError: string | null = null;
  const ok = await withTenant(active.tenantId, async (tx) => {
    const [c] = await tx
      .select({ id: conversations.id, kind: conversations.kind, title: conversations.title })
      .from(conversationMembers)
      .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
      .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, user.id)));
    if (!c) return false;
    const policy = await messagingPolicy(tx, active.tenantId);
    if (!canSend(c.kind, active.role, policy)) return false;
    // Store the files first: one that is refused (type, size) stops the whole message, so nothing is half-sent.
    const stored = [];
    for (const f of attached) {
      const s = await storeDocumentFile(tx, active.tenantId, user.id, f);
      if ("error" in s) {
        fileError = s.error;
        return false;
      }
      stored.push(s);
    }
    const id = await addMessage(tx, active.tenantId, { id: c.id, title: c.kind === "team" ? "Team chat" : "New message" }, user.id, user.name, body.value);
    if (stored.length) await tx.insert(messageAttachments).values(stored.map((s) => ({ tenantId: active.tenantId, messageId: id, fileId: s.fileId, name: s.filename })));
    return true;
  });
  refresh();
  redirect(`${home}/${conversationId}${ok ? "" : `?error=${encodeURIComponent(fileError ?? "You can't send messages in this conversation.")}`}`);
}

/** Managers and admins: post a read-only announcement to everyone or to a team. */
export async function sendAnnouncement(form: FormData) {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "messaging");
  const parsed = parseAnnouncement({ title: str(form, "title"), body: str(form, "body") });
  if ("error" in parsed) redirect(`/messaging?error=${encodeURIComponent(parsed.error)}`);
  const audience = parseAudience(str(form, "audience"));
  if (!audience) redirect(`/messaging?error=${encodeURIComponent("Choose who the announcement is for.")}`);

  const out = await withTenant(active.tenantId, async (tx) => {
    let recipients: string[];
    if (audience.kind === "all") recipients = (await tx.select({ id: memberships.userId }).from(memberships)).map((r) => r.id);
    else recipients = await teamUserIds(tx, audience.teamId);
    recipients = [...new Set([...recipients, user.id])];
    if (recipients.length < 2) return null;
    const [c] = await tx
      .insert(conversations)
      .values({ tenantId: active.tenantId, kind: "announcement", title: parsed.value.title, teamId: audience.kind === "team" ? audience.teamId : null, createdBy: user.id })
      .returning({ id: conversations.id });
    await tx.insert(conversationMembers).values(recipients.map((u) => ({ tenantId: active.tenantId, conversationId: c.id, userId: u })));
    await addMessage(tx, active.tenantId, { id: c.id, title: parsed.value.title }, user.id, user.name, parsed.value.body);
    await tx
      .insert(auditLog)
      .values({
        tenantId: active.tenantId,
        actorUserId: user.id,
        action: "message.announce",
        entity: "tenant",
        entityId: active.tenantId,
        meta: { title: parsed.value.title, audience: audience.kind, people: recipients.length - 1 },
      });
    return { id: c.id, n: recipients.length - 1 };
  });
  if (!out) redirect(`/messaging?error=${encodeURIComponent("There's nobody to send that to.")}`);
  refresh();
  redirect(`/messaging/${out.id}?sent=${out.n}`);
}

/** Open a team's conversation, creating it and syncing its members from the team. Staff can only open their own team's. */
export async function openTeamChat(teamId: string) {
  const { user, active } = await requireRole("employee", "manager");
  await requireModule(active.tenantId, "messaging");
  const home = base(isManager(active.role));
  const id = await withTenant(active.tenantId, async (tx) => {
    const policy = await messagingPolicy(tx, active.tenantId);
    if (!canSend("team", active.role, policy) && !isManager(active.role)) return null;
    const [team] = await tx.select({ id: teams.id, managerUserId: teams.managerUserId }).from(teams).where(eq(teams.id, teamId));
    if (!team) return null;
    const mine = await tx
      .select({ id: employees.id })
      .from(employees)
      .where(and(eq(employees.userId, user.id), eq(employees.teamId, teamId)));
    if (!isManager(active.role) && !mine.length) return null;
    const key = teamKey(teamId);
    let [c] = await tx.select({ id: conversations.id }).from(conversations).where(eq(conversations.convKey, key));
    if (!c) [c] = await tx.insert(conversations).values({ tenantId: active.tenantId, kind: "team", teamId, convKey: key, createdBy: user.id }).returning({ id: conversations.id });
    const wanted = [...new Set([...(await teamUserIds(tx, teamId)), ...(team.managerUserId ? [team.managerUserId] : []), user.id])];
    await tx
      .insert(conversationMembers)
      .values(wanted.map((u) => ({ tenantId: active.tenantId, conversationId: c.id, userId: u })))
      .onConflictDoNothing();
    return c.id;
  });
  if (!id) redirect(`${home}?error=${encodeURIComponent("You can't open that team chat.")}`);
  refresh();
  redirect(`${home}/${id}`);
}

/** Admins: what staff may send. */
export async function saveMessagingPolicy(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  const policy = parsePolicy({ staffDirect: str(form, "staffDirect"), teamChat: form.get("teamChat") === "on" });
  if (!policy) return { error: "Choose what staff can do." };
  await withTenant(active.tenantId, async (tx) => {
    const before = await messagingPolicy(tx, active.tenantId);
    await tx.update(tenants).set({ messagingPolicy: policy }).where(eq(tenants.id, active.tenantId));
    await tx
      .insert(auditLog)
      .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.messaging", entity: "tenant", entityId: active.tenantId, meta: { from: before, to: policy } });
  });
  revalidatePath("/settings/messaging");
  refresh();
  return { ok: "Messaging policy saved." };
}
