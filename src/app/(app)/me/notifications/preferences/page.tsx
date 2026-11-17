import { NotificationPrefs } from "@/components/notification-prefs";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Notification preferences" };

export default async function MyPrefsPage({ searchParams }: PageProps<"/me/notifications/preferences">) {
  const { user, active } = await requireRole("employee");
  const sp = await searchParams;
  return <NotificationPrefs base="/me/notifications" tenantId={active.tenantId} userId={user.id} role="employee" saved={sp.saved === "1"} />;
}
