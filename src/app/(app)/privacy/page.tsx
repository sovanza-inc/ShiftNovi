import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Privacy & location" };

export default async function PrivacyPage() {
  await requireRole("admin");
  return (
    <>
      <PageHeader title="Privacy & location" />
      <ComingSoon title="Privacy & location" items={["Biometric and location notices with versions", "Employee consent records", "Location features, auto clock-in and retention period"]} />
    </>
  );
}
