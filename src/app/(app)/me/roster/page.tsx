import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";

export const metadata = { title: "My roster" };

export default async function MeRosterPage() {
  await requireRole("employee");
  return (
    <>
      <PageHeader title="My roster" />
      <ComingSoon title="My roster" items={["Your published shifts and approved leave", "Open shifts you can claim"]} />
    </>
  );
}
