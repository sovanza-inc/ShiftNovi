import { Megaphone, MessageSquare, Paperclip, Users } from "lucide-react";
import Link from "next/link";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui";
import { fmtDateTime, fmtShortDate } from "@/lib/format";
import type { ConversationKind, ConversationRow } from "@/lib/chat";

const ICON: Record<ConversationKind, React.ReactNode> = { announcement: <Megaphone className="size-4" />, direct: <MessageSquare className="size-4" />, team: <Users className="size-4" /> };
const KIND_LABEL: Record<ConversationKind, string> = { announcement: "Announcement", direct: "Message", team: "Team chat" };

/** Conversation list. `base` is /messaging for managers and /me/messages for staff. */
export function ConversationList({ rows, base }: { rows: ConversationRow[]; base: string }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Conversations" />
      {rows.length === 0 ? (
        <EmptyState icon={<MessageSquare className="size-5" />} title="No messages yet" detail="Announcements, direct messages and team chats you're part of appear here." />
      ) : (
        <ul className="border-t border-line-soft">
          {rows.map((r) => (
            <li key={r.id} className="border-b border-line-soft last:border-0">
              <Link href={`${base}/${r.id}`} className="flex items-start gap-3 px-4 py-3 text-[13px] hover:bg-pale/50">
                <span className="mt-0.5 text-subtle">{ICON[r.kind]}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate ${r.unread ? "font-semibold text-ink" : "font-medium text-ink"}`}>{r.title}</span>
                  <span className="block truncate text-xs text-subtle">{r.preview}</span>
                </span>
                <span className="flex flex-col items-end gap-1 text-xs text-subtle">
                  {fmtShortDate(r.lastMessageAt)}
                  {r.unread ? <Badge tone="info">New</Badge> : <span>{KIND_LABEL[r.kind]}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

type ThreadMessage = { id: string; body: string; at: Date; senderId: string | null; sender: string | null; attachments?: { id: string; name: string }[] };

/** The messages in one conversation, mine on the right. */
export function MessageList({ items, me }: { items: ThreadMessage[]; me: string }) {
  return (
    <ul className="grid gap-3 p-4">
      {items.map((m) => {
        const mine = m.senderId === me;
        return (
          <li key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
            <span className="mb-0.5 text-[11px] text-subtle">
              {mine ? "You" : (m.sender ?? "Former member")} · {fmtDateTime(m.at)}
            </span>
            <span className={`max-w-[85%] rounded-lg px-3 py-2 text-[13px] whitespace-pre-line ${mine ? "bg-primary text-white" : "bg-pale text-ink"}`}>{m.body}</span>
            {m.attachments && m.attachments.length > 0 && (
              <span className="mt-1 flex max-w-[85%] flex-wrap gap-1.5">
                {m.attachments.map((a) => (
                  <a key={a.id} href={`/message-files/${a.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md border border-line bg-white px-2 py-1 text-[11px] text-ink hover:bg-pale">
                    <Paperclip className="size-3" aria-hidden /> {a.name}
                  </a>
                ))}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
