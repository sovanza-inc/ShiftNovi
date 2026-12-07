import Link from "next/link";
import { ActionForm, buttonClass, Card, fieldClass, InfoCard, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { companyMappings, PAY_CATEGORIES } from "@/lib/payroll";
import { SettingsTabs } from "../tabs";
import { saveCompanyMappings } from "./actions";

export const metadata = { title: "Payroll mapping" };

/** Company-wide payroll mappings (lead spec, Payroll tab §4). People inherit these unless overridden on their Payroll tab. */
export default async function PayrollMappingPage() {
  const { active } = await requireRole("admin");
  const { company, leave } = await withTenant(active.tenantId, (tx) => companyMappings(tx, active.tenantId));

  return (
    <>
      <PageHeader title="Payroll mapping" meta="Which payroll software category each ShiftNovi pay category exports to." />
      <SettingsTabs current="/settings/payroll" role={active.role} />
      <div className="grid max-w-3xl gap-5">
        <Card className="p-5">
          <ActionForm action={saveCompanyMappings} submit="Save mappings" resetOnSuccess={false}>
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-line text-left text-xs text-subtle">
                  <th className="py-2 font-medium">Pay category</th>
                  <th className="py-2 font-medium">Payroll category</th>
                </tr>
              </thead>
              <tbody>
                {PAY_CATEGORIES.map((c) => (
                  <tr key={c.key} className="border-b border-line-soft">
                    <td className="py-2 text-ink">{c.label}</td>
                    <td className="py-2">
                      <input name={`map.${c.key}`} aria-label={`${c.label} payroll category`} defaultValue={company[c.key] ?? ""} placeholder={c.suggested} className={`${fieldClass} h-9`} />
                    </td>
                  </tr>
                ))}
                {leave.map((l) => (
                  <tr key={l.id} className="border-b border-line-soft">
                    <td className="py-2 text-ink">{l.name}</td>
                    <td className="py-2 text-xs text-subtle">
                      {l.payrollCode ?? "No payroll code"} ·{" "}
                      <Link href="/settings/leave-types" className={buttonClass.link}>
                        set in Leave types
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ActionForm>
        </Card>
        <InfoCard title="Before a payroll provider is connected">
          Type the category names used in your payroll software (e.g. &ldquo;Ordinary Time&rdquo;). Once Xero, MYOB or QuickBooks is connected, these become a pick-list of the provider&apos;s own
          categories and are checked. Exports stay blocked for anyone with a category that needs a mapping.
        </InfoCard>
      </div>
    </>
  );
}
