import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { withTenant } from "@/db";
import { tenants } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { isPersonType, tabsFor } from "@/lib/people/rules";
import { PersonalForm } from "../../personal-form";
import { ProfileShell } from "../../profile-shell";

export const metadata = { title: "Add person" };

/** Add Person, step 2: the Personal tab. Saving creates the person and opens the next tab. */
export default async function NewPersonPage({ params }: PageProps<"/people/new/[type]">) {
  const { active } = await requireRole("manager");
  const { type } = await params;
  if (!isPersonType(type)) notFound();
  const [t] = await withTenant(active.tenantId, (tx) => tx.select({ payrollAddon: tenants.payrollAddon }).from(tenants).where(eq(tenants.id, active.tenantId)));
  return (
    <ProfileShell person={{ personType: type }} tabs={tabsFor(type, { payroll: t.payrollAddon, forms: false })} current="personal">
      <PersonalForm v={{ personType: type }} today={ymdIn(new Date())} />
    </ProfileShell>
  );
}
