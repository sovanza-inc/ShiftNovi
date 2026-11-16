import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Roster" };

export default async function RosterPage() {
  await requireRole("manager");
  return (
    <>
      <PageHeader title="Roster" />
      <ComingSoon title="Weekly roster builder" items={["Weekly drag-and-drop shift builder (R1)", "Hours against budget per day", "Open shifts staff can claim", "Approved leave shown on the roster", "Publish and notify staff by push and email (R3)"]} />
    </>
  );
}
