import { InboxScreen } from "@/components/messaging/screens";
import { requireRole } from "@/lib/auth/session";
import { requireModule } from "@/lib/modules";

export const metadata = { title: "Messaging" };

/** Messaging for managers and admins: announcements, direct messages and team chats. */
export default async function MessagingPage({ searchParams }: PageProps<"/messaging">) {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "messaging");
  const sp = await searchParams;
  return <InboxScreen who={{ user, active }} error={typeof sp.error === "string" ? sp.error : undefined} />;
}
