import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireRole("manager");
  return (
    <>
      <PageHeader title="Settings" />
      <ComingSoon title="Workspace settings" items={["Location & privacy settings, retention period", "Users, roles and permissions", "Billing and plan (Stripe)", "Audit log"]} />
    </>
  );
}
