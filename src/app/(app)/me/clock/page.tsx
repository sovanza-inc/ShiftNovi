import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Clock" };

export default async function MeClockPage() {
  await requireRole("employee");
  return (
    <>
      <PageHeader title="Clock" />
      <ComingSoon title="Clock in & out" items={["Map with the site boundary, checked at the moment you tap", "Start / end break, clock out", "Today's punches with source and verification", "Use the site terminal instead"]} />
    </>
  );
}
