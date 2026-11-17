import { ComingSoon, PageHeader } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth/session";

export const metadata = { title: "Support sessions" };

export default async function SupportPage() {
  await requireSuperAdmin();
  return (
    <>
      <PageHeader title="Support sessions" />
      <ComingSoon
        title="Support sessions"
        items={["Open a time-limited support session with a reason", "A banner shows inside the workspace while it is active", "Every session is written to the workspace audit log"]}
      />
    </>
  );
}
