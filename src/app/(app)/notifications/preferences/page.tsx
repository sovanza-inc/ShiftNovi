import { NotificationPrefs } from "@/components/notifications/notification-prefs";
import { requireRole } from "@/lib/auth/session";

export const metadata = { title: "Notification preferences" };

export default async function PrefsPage({ searchParams }: PageProps<"/notifications/preferences">) {
  const { user, active } = await requireRole("manager");
  const sp = await searchParams;
  return <NotificationPrefs base="/notifications" tenantId={active.tenantId} userId={user.id} role={active.role} saved={sp.saved === "1"} />;
}
