import { ComingSoon, PageHeader } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth/session";

export const metadata = { title: "Platform usage" };

export default async function UsagePage() {
  await requireSuperAdmin();
  return (
    <>
      <PageHeader title="Platform usage" />
      <ComingSoon title="Platform usage" items={["Punches per day by source", "Sync failures by organisation", "AI requests and cost per organisation"]} />
    </>
  );
}
