import { NotificationCentre } from "@/components/notifications/notification-centre";
import { requireRole } from "@/lib/auth/session";

export const metadata = { title: "Notifications" };

export default async function MyNotificationsPage({ searchParams }: PageProps<"/me/notifications">) {
  const { user, active } = await requireRole("employee");
  const sp = await searchParams;
  return <NotificationCentre base="/me/notifications" tenantId={active.tenantId} userId={user.id} staff={false} filter={typeof sp.filter === "string" ? sp.filter : "all"} />;
}
