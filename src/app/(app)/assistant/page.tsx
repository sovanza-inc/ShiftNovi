import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth/session";

export const metadata = { title: "AI Assistant" };

export default async function AssistantPage() {
  await requireRole("manager");
  return (
    <>
      <PageHeader title="AI Assistant" />
      <ComingSoon title="AI assistant" items={["Plain-English report requests that show the filters used", "Anomaly explanations for exceptions", "Usage metered per workspace"]} />
    </>
  );
}
