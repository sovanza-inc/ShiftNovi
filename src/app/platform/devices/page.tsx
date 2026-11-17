import { ComingSoon, PageHeader } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth/session";

export const metadata = { title: "Device fleet" };

export default async function FleetPage() {
  await requireSuperAdmin();
  return (
    <>
      <PageHeader title="Device fleet" />
      <ComingSoon title="Terminals across all customers" items={["Online / offline status and firmware", "Unknown serial numbers trying to connect"]} />
    </>
  );
}
