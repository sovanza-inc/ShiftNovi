import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth/session";

export const metadata = { title: "Starter forms" };

export default async function FormsPage() {
  await requireRole("employee");
  return (
    <>
      <PageHeader title="Starter forms" />
      <ComingSoon title="Starter forms" items={["Tax file number declaration and super choice", "Bank details and emergency contact", "Site induction checklist"]} />
    </>
  );
}
