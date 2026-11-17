import { NotificationCentre } from "@/components/notifications/notification-centre";
import { requireRole } from "@/lib/auth/session";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const { user, active } = await requireRole("manager");
  const sp = await searchParams;
  return <NotificationCentre base="/notifications" tenantId={active.tenantId} userId={user.id} staff filter={typeof sp.filter === "string" ? sp.filter : "all"} />;
}
