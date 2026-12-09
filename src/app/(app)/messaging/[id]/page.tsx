import { ThreadScreen } from "@/components/messaging/screens";
import { requireRole } from "@/lib/auth/session";
import { requireModule } from "@/lib/modules";

export const metadata = { title: "Conversation" };

export default async function ConversationPage({ params, searchParams }: PageProps<"/messaging/[id]">) {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "messaging");
  const { id } = await params;
  const sp = await searchParams;
  return <ThreadScreen who={{ user, active }} id={id} sent={typeof sp.sent === "string" ? sp.sent : undefined} error={typeof sp.error === "string" ? sp.error : undefined} />;
}
