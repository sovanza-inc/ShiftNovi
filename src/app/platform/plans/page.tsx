import { ComingSoon, PageHeader } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth/session";

export const metadata = { title: "Plans" };

export default async function PlansPage() {
  await requireSuperAdmin();
  return (
    <>
      <PageHeader title="Plans & products" />
      <ComingSoon title="Stripe plans" items={["Plans priced per employee or per site", "Employee, site and AI limits per plan", "Linked Stripe products and prices"]} />
    </>
  );
}
