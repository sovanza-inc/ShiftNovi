// Messaging (lead spec: Messaging module, My Messages §7.9). Announcements go from managers to everyone or a team and are
// read-only; direct messages are between two people; each team has one team conversation. Who may send follows the
// workspace's messaging policy. Pure, so the forms, actions and pages share it.

export type ConversationKind = "announcement" | "direct" | "team";
export type Role = "admin" | "manager" | "employee";

export type MessagingPolicy = {
  /** What staff may do with direct messages: nothing, message managers and admins only, or message anyone. */
  staffDirect: "off" | "managers" | "anyone";
  /** Staff may post in their own team's conversation. */
  teamChat: boolean;
};
export const DEFAULT_POLICY: MessagingPolicy = { staffDirect: "managers", teamChat: true };
export const withPolicy = (p: Partial<MessagingPolicy> | null | undefined): MessagingPolicy => ({ ...DEFAULT_POLICY, ...(p ?? {}) });
export const STAFF_DIRECT_LABEL: Record<MessagingPolicy["staffDirect"], string> = {
  off: "Staff can't start or send direct messages",
  managers: "Staff can message managers and admins",
  anyone: "Staff can message anyone in the workspace",
};

export const MAX_BODY = 2000;
export const isManager = (r: Role) => r === "manager" || r === "admin";

/** Can this person start a direct message with someone of the target role? */
export function canStartDirect(policy: MessagingPolicy, sender: Role, target: Role): boolean {
  if (isManager(sender)) return true;
  if (policy.staffDirect === "off") return false;
  return policy.staffDirect === "anyone" || isManager(target);
}

/** Can this person post in a conversation they belong to? Announcements are read-only for everyone. */
export function canSend(kind: ConversationKind, sender: Role, policy: MessagingPolicy): boolean {
  if (kind === "announcement") return false;
  if (isManager(sender)) return true;
  return kind === "direct" ? policy.staffDirect !== "off" : policy.teamChat;
}

/** A stable key for a pair of people, so the same two always share one conversation. */
export const directKey = (a: string, b: string) => `d:${[a, b].sort().join(":")}`;
export const teamKey = (teamId: string) => `t:${teamId}`;

const clean = (v: string) => v.replace(/\r\n/g, "\n").trim();

export function parseBody(body: string): { value: string } | { error: string } {
  const v = clean(body);
  if (!v) return { error: "Write a message first." };
  if (v.length > MAX_BODY) return { error: `Keep messages to ${MAX_BODY.toLocaleString("en-AU")} characters.` };
  return { value: v };
}

export function parseAnnouncement(i: { title: string; body: string }): { value: { title: string; body: string } } | { error: string } {
  const title = i.title.trim().replace(/\s+/g, " ");
  if (title.length < 3) return { error: "Give the announcement a short title." };
  if (title.length > 100) return { error: "Keep the title to 100 characters." };
  const body = parseBody(i.body);
  if ("error" in body) return body;
  return { value: { title, body: body.value } };
}

/** "all" or "team:<uuid>". */
export function parseAudience(v: string): { kind: "all" } | { kind: "team"; teamId: string } | null {
  if (v === "all") return { kind: "all" };
  const m = /^team:([0-9a-f-]{36})$/.exec(v);
  return m ? { kind: "team", teamId: m[1] } : null;
}

export const preview = (body: string, n = 90) => {
  const one = body.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
};

export const isUnread = (lastMessageAt: Date, lastReadAt: Date | null) => !lastReadAt || lastMessageAt > lastReadAt;

export function parsePolicy(i: { staffDirect: string; teamChat: boolean }): MessagingPolicy | null {
  return i.staffDirect === "off" || i.staffDirect === "managers" || i.staffDirect === "anyone" ? { staffDirect: i.staffDirect, teamChat: i.teamChat } : null;
}
