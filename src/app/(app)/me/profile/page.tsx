import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Profile & privacy" };

export default async function MeProfilePage() {
  await requireRole("employee");
  return (
    <>
      <PageHeader title="Profile & privacy" />
      <ComingSoon title="Profile & privacy" items={["Personal details and emergency contact", "Biometric and location notices, withdraw consent", "Change password and multi-factor sign-in"]} />
    </>
  );
}
