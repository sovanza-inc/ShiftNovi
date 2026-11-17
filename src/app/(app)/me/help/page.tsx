import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth/session";

export const metadata = { title: "Help assistant" };

export default async function HelpPage() {
  await requireRole("employee");
  return (
    <>
      <PageHeader title="Help assistant" />
      <ComingSoon title="Help assistant" items={["Ask how to do anything in ShiftNovi", "Answers come from the product guide, with links to the right screen"]} />
    </>
  );
}
