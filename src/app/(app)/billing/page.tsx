import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth/session";

export const metadata = { title: "Billing" };

export default async function BillingPage() {
  await requireRole("admin");
  return (
    <>
      <PageHeader title="Billing & plan" />
      <ComingSoon title="Billing & plan" items={["Plan, usage against limits and AI allowance", "Stripe customer portal and GST invoices", "Failed-payment retries"]} />
    </>
  );
}
