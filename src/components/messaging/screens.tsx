import { notFound } from "next/navigation";
import { BackLink, Badge, buttonClass, Card, CardHeader, Field, fieldClass, Notice, PageHeader, textareaClass } from "@/components/ui";
import { withTenant } from "@/db";
import { asc, eq } from "drizzle-orm";
import { employees, teams } from "@/db/schema";
import { canSend, isManager, listConversations, MAX_BODY, messagingPolicy, openThread, people, type Role } from "@/lib/chat";
import { fmtDateTime } from "@/lib/format";
import { openTeamChat, postMessage, sendAnnouncement, startDirect } from "@/app/(app)/messaging/actions";
import { ConversationList, MessageList } from "./parts";

type Who = { user: { id: string; name: string }; active: { tenantId: string; role: Role } };

const ErrorBox = ({ text }: { text: string }) => <p className="mb-4 rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-[13px] text-danger">{text}</p>;

/** Messaging home: my conversations, a new-message form (as the policy allows) and, for managers, announcements. */
export async function InboxScreen({ who, error }: { who: Who; error?: string }) {
  const { user, active } = who;
  const mgr = isManager(active.role);
  const base = mgr ? "/messaging" : "/me/messages";
  const d = await withTenant(active.tenantId, async (tx) => {
    const policy = await messagingPolicy(tx, active.tenantId);
    const rows = await listConversations(tx, user.id);
    const canDirect = mgr || policy.staffDirect !== "off";
    const recipients = canDirect ? await people(tx, user.id, !mgr && policy.staffDirect === "managers") : [];
    const allTeams = await tx.select({ id: teams.id, name: teams.name }).from(teams).orderBy(asc(teams.name));
    const [mine] = mgr ? [] : await tx.select({ teamId: employees.teamId }).from(employees).where(eq(employees.userId, user.id));
    const chatTeams = mgr ? allTeams : policy.teamChat && mine?.teamId ? allTeams.filter((t) => t.id === mine.teamId) : [];
    return { policy, rows, canDirect, recipients, allTeams, chatTeams };
  });

  return (
    <>
      <PageHeader title={mgr ? "Messaging" : "Messages"} meta="Announcements, direct messages and team chats." />
      {error && <ErrorBox text={error} />}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <ConversationList rows={d.rows} base={base} />
        <div className="grid gap-5">
          <Card>
            <CardHeader title="New message" />
            <div className="border-t border-line-soft p-4">
              {!d.canDirect ? (
                <p className="text-xs text-subtle">Your workspace doesn&rsquo;t let staff start direct messages. You can still read announcements and your team chat.</p>
              ) : (
                <form action={startDirect} className="grid gap-3">
                  <Field label="To">
                    <select name="toUserId" defaultValue="" className={fieldClass}>
                      <option value="" disabled>
                        Choose…
                      </option>
                      {d.recipients.map((p) => (
                        <option key={p.userId} value={p.userId}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Message">
                    <textarea name="body" rows={3} maxLength={MAX_BODY} className={textareaClass} />
                  </Field>
                  <div>
                    <button className={buttonClass.primary}>Send message</button>
                  </div>
                </form>
              )}
            </div>
          </Card>
          {d.chatTeams.length > 0 && (
            <Card>
              <CardHeader title="Team chats" />
              <ul className="border-t border-line-soft">
                {d.chatTeams.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 border-b border-line-soft px-4 py-2.5 text-[13px] last:border-0">
                    <span className="flex-1 text-ink">{t.name}</span>
                    <form action={openTeamChat.bind(null, t.id)}>
                      <button className={buttonClass.secondary}>Open</button>
                    </form>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {mgr && (
            <Card>
              <CardHeader title="New announcement" />
              <div className="border-t border-line-soft p-4">
                <form action={sendAnnouncement} className="grid gap-3">
                  <Field label="Title">
                    <input name="title" maxLength={100} className={fieldClass} />
                  </Field>
                  <Field label="To">
                    <select name="audience" defaultValue="all" className={fieldClass}>
                      <option value="all">Everyone</option>
                      {d.allTeams.map((t) => (
                        <option key={t.id} value={`team:${t.id}`}>
                          {t.name} team
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Message">
                    <textarea name="body" rows={4} maxLength={MAX_BODY} className={textareaClass} />
                  </Field>
                  <p className="text-[11px] text-subtle">Announcements are read-only. People reply with a direct message.</p>
                  <div>
                    <button className={buttonClass.primary}>Send announcement</button>
                  </div>
                </form>
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

/** One conversation: its messages, a reply box when the policy allows, and read counts on announcements. */
export async function ThreadScreen({ who, id, sent, error }: { who: Who; id: string; sent?: string; error?: string }) {
  const { user, active } = who;
  const base = isManager(active.role) ? "/messaging" : "/me/messages";
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await withTenant(active.tenantId, async (tx) => {
    const policy = await messagingPolicy(tx, active.tenantId);
    const thread = await openThread(tx, id, user.id);
    return thread ? { thread, send: canSend(thread.kind, active.role, policy) } : null;
  });
  if (!d) notFound();
  const { thread } = d;
  const readers = thread.members.filter((m) => m.userId !== thread.createdBy && m.lastReadAt);
  const audience = thread.members.length - 1;

  return (
    <>
      <BackLink href={base}>{isManager(active.role) ? "Messaging" : "Messages"}</BackLink>
      <PageHeader
        title={thread.title}
        meta={
          <span className="flex items-center gap-2">
            <Badge tone="neutral" dot={false}>
              {thread.kind === "announcement" ? "Announcement" : thread.kind === "team" ? "Team chat" : "Direct message"}
            </Badge>
            {thread.kind === "announcement" && thread.createdBy === user.id && (
              <span>
                Read by {readers.length} of {audience}
              </span>
            )}
          </span>
        }
      />
      {sent && (
        <Notice>
          Announcement sent to {sent} {sent === "1" ? "person" : "people"}.
        </Notice>
      )}
      {error && <ErrorBox text={error} />}
      <Card className="max-w-3xl">
        <MessageList items={thread.messages} me={user.id} />
        <div className="border-t border-line-soft p-4">
          {d.send ? (
            <form action={postMessage.bind(null, id)} className="grid gap-3">
              <textarea name="body" rows={3} maxLength={MAX_BODY} aria-label="Message" placeholder="Write a message…" className={textareaClass} />
              <label className="grid gap-1 text-[11px] text-subtle">
                Attach files (optional, up to 3; PDF, image, Word or Excel, 10 MB each)
                <input name="files" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.heic,.docx,.xlsx" className="text-xs text-ink file:mr-2 file:rounded-md file:border file:border-line file:bg-white file:px-2 file:py-1" />
              </label>
              <div>
                <button className={buttonClass.primary}>Send</button>
              </div>
            </form>
          ) : (
            <p className="text-xs text-subtle">
              {thread.kind === "announcement" ? "This is an announcement, so it can't be replied to. Send a direct message instead." : "You can't send messages in this conversation."}
            </p>
          )}
          {thread.messages.length > 0 && <p className="mt-2 text-[11px] text-subtle">Last message {fmtDateTime(thread.messages[thread.messages.length - 1].at)}</p>}
        </div>
      </Card>
    </>
  );
}
