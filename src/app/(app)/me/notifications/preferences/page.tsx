import { NotificationPrefs } from "@/components/notifications/notification-prefs";
import { requireRole } from "@/lib/auth/session";

export const metadata = { title: "Notification preferences" };

export default async function MyPrefsPage({ searchParams }: PageProps<"/me/notifications/preferences">) {
  const { user, active } = await requireRole("employee");
  const sp = await searchParams;
  return <NotificationPrefs base="/me/notifications" tenantId={active.tenantId} userId={user.id} role="employee" saved={sp.saved === "1"} />;
}
