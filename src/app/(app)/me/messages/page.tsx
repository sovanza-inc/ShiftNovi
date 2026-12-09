import { InboxScreen } from "@/components/messaging/screens";
import { requireRole } from "@/lib/auth/session";
import { requireModule } from "@/lib/modules";

export const metadata = { title: "Messages" };

/** Messages for staff: announcements, direct messages and team chats. */
export default async function MyMessagesPage({ searchParams }: PageProps<"/me/messages">) {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "messaging");
  const sp = await searchParams;
  return <InboxScreen who={{ user, active }} error={typeof sp.error === "string" ? sp.error : undefined} />;
}
