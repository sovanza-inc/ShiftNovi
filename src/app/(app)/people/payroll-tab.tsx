import { Banknote, Car, Factory, Pencil, Receipt } from "lucide-react";
import Link from "next/link";
import { ActionForm, Badge, buttonClass, DefinitionList, Drawer, EmptyState, Field, fieldClass, Notice, Table, Td, Th, THead, Tr, type Tone } from "@/components/ui";
import type { employees } from "@/db/schema";
import { dollars } from "@/lib/expenses/rules";
import { kmText } from "@/lib/mileage/rules";
import { qtyText } from "@/lib/production/rules";
import { fmtDateTime } from "@/lib/format";
import { MAPPING_STATUS, type MappingStatus, type PersonPayroll } from "@/lib/payroll";
import { savePayroll } from "./actions";
import { savePersonMappings, setPayrollExcluded } from "./payroll-actions";
import { CollapsibleSection } from "./profile-shell";

const MAP_TONE: Record<MappingStatus, Tone> = { mapped: "success", not_mapped: "neutral", mapping_required: "warning", invalid: "danger" };

/** A summary section for a module that isn't built yet (§5–7): shows the period and says plainly what's missing. */
function ModuleSummary({ title, icon: Icon, period, module }: { title: string; icon: typeof Factory; period: string; module: string }) {
  return (
    <CollapsibleSection title={title}>
      <div className="flex items-center gap-3 text-xs">
        <Icon className="size-5 text-subtle" strokeWidth={1.5} />
        <span className="flex-1 text-subtle">
          Pay period {period}. Approved records from the {module} module appear here once it&apos;s set up. Entry and approval happen in that module, not on this tab.
        </span>
        <Badge tone="neutral" dot={false}>
          Not available yet
        </Badge>
      </div>
    </CollapsibleSection>
  );
}

/**
 * People → Payroll (lead spec, Payroll tab §2–8): integration, pay categories and mappings, production, expenses,
 * mileage and payroll history. ShiftNovi hands hours to payroll software; it never stores bank, tax or super details.
 */
export function PayrollTab({ person, data, isAdmin, editing, notice }: { person: typeof employees.$inferSelect; data: PersonPayroll; isAdmin: boolean; editing: boolean; notice?: string }) {
  const base = `/people/${person.id}/payroll`;
  const eligibility = person.payrollExcluded ? ["Excluded from exports", "neutral"] : data.blocked ? ["Blocked: mapping required", "warning"] : ["Eligible", "success"];

  return (
    <div className="grid gap-5">
      {notice && <Notice>{notice}</Notice>}
      <CollapsibleSection title="Payroll Integration" aside={<Banknote className="size-4 text-navy" />}>
        <div className="grid gap-5 lg:grid-cols-2">
          <DefinitionList
            items={[
              ["Payroll provider", data.provider ? data.provider.name : <Badge tone="neutral">Not Connected</Badge>],
              ["Payroll employee name", `${person.firstName} ${person.lastName}`],
              [
                "Employee mapping",
                <Badge key="m" tone={data.employeeMapped ? "success" : "warning"}>
                  {data.employeeMapped ? "Mapped" : "Employee Not Mapped"}
                </Badge>,
              ],
              ["Sync status", data.provider ? "—" : "Starts when a provider is connected"],
              ["Last successful sync", "—"],
              [
                "Payroll export",
                <Badge key="e" tone={eligibility[1] as Tone}>
                  {eligibility[0]}
                </Badge>,
              ],
            ]}
          />
          <div className="grid content-start gap-4">
            <ActionForm action={savePayroll} submit="Save payroll ID" resetOnSuccess={false}>
              <input type="hidden" name="id" value={person.id} />
              <Field label="External payroll employee ID" help="Their ID in Xero, MYOB or QuickBooks. It doesn't need to match the Person ID.">
                <input name="payrollExternalId" defaultValue={person.payrollExternalId ?? ""} disabled={!isAdmin} className={fieldClass} />
              </Field>
            </ActionForm>
            {isAdmin && (
              <form action={setPayrollExcluded.bind(null, person.id, !person.payrollExcluded)}>
                <button className={buttonClass.secondary}>{person.payrollExcluded ? "Include in payroll exports" : "Exclude from payroll exports"}</button>
              </form>
            )}
            {!data.provider && (
              <p className="text-[11px] text-subtle">
                Connect payroll under{" "}
                <Link href="/integrations" className={buttonClass.link}>
                  Integrations
                </Link>{" "}
                once Xero, MYOB or QuickBooks access is set up. The connection is company-wide; people are matched by their payroll ID.
              </p>
            )}
          </div>
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        title="Pay Categories"
        aside={
          isAdmin && (
            <Link href={`${base}?map=1`} scroll={false} className={`${buttonClass.secondary} h-8 text-xs`}>
              <Pencil className="size-3.5" /> Edit Mapping
            </Link>
          )
        }
      >
        <div className="-m-5">
          <Table>
            <THead>
              <Th>Pay category</Th>
              <Th>Rate</Th>
              <Th>Payroll mapping</Th>
              <Th>Status</Th>
            </THead>
            <tbody>
              {data.rows.map((r) => (
                <Tr key={r.key}>
                  <Td className="font-medium">{r.label}</Td>
                  <Td className="text-subtle">{r.rate}</Td>
                  <Td>
                    {r.mapping ?? "—"}
                    {r.source && (
                      <span className="block text-[11px] text-subtle">{r.source === "person" ? "Set for this person" : r.source === "company" ? "Company default" : "Leave type payroll code"}</span>
                    )}
                  </Td>
                  <Td>
                    <Badge tone={MAP_TONE[r.status]}>{MAPPING_STATUS[r.status]}</Badge>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
        <p className="mt-6 text-[11px] text-subtle">
          Rates come from Pay Conditions and can&apos;t be edited here. Company defaults are in{" "}
          <Link href="/settings/payroll" className={buttonClass.link}>
            Settings → Payroll mapping
          </Link>
          .{data.blocked && " Exports are blocked for this person until every category they're paid under is mapped."}
        </p>
        {data.history.length > 0 && (
          <div className="mt-4 border-t border-line-soft pt-3">
            <p className="mb-2 text-xs font-semibold text-ink">Mapping and export changes</p>
            <ul className="grid gap-1 text-[11px] text-subtle">
              {data.history.map((h, i) => (
                <li key={i}>
                  {fmtDateTime(h.at)} · {h.action === "payroll.mapping" ? "Mapping changed" : h.action === "payroll.excluded" ? "Excluded from exports" : "Included in exports"}
                  {h.actor && ` by ${h.actor}`}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CollapsibleSection>

      {data.production ? (
        <CollapsibleSection title="Production Earnings">
          <div className="flex items-start gap-3 text-xs">
            <Factory className="size-5 text-subtle" strokeWidth={1.5} />
            <span className="flex-1 text-subtle">
              {data.production.records === 0 ? (
                <>Pay period {data.period.label}: no approved production.</>
              ) : (
                <>
                  Pay period {data.period.label}: {data.production.records} approved record{data.production.records === 1 ? "" : "s"}, {dollars(data.production.cents)} earned.
                  <span className="mt-1 block">{data.production.units.map((u) => `${qtyText(u.hundredths)} ${u.unit}`).join(" · ")}</span>
                </>
              )}
            </span>
            <Link href={`/production?person=${person.id}&period=${data.period.startYmd}`} className={buttonClass.secondary}>
              View Production
            </Link>
          </div>
        </CollapsibleSection>
      ) : (
        <ModuleSummary title="Production Earnings" icon={Factory} period={data.period.label} module="Production" />
      )}
      {data.expenses ? (
        <CollapsibleSection title="Expenses">
          <div className="flex items-center gap-3 text-xs">
            <Receipt className="size-5 text-subtle" strokeWidth={1.5} />
            <span className="flex-1 text-subtle">
              Pay period {data.period.label}: {data.expenses.count} approved claim{data.expenses.count === 1 ? "" : "s"}, {dollars(data.expenses.cents)} to reimburse. Mileage is counted separately.
            </span>
            <Link href={`/expenses?person=${person.id}&period=${data.period.startYmd}`} className={buttonClass.secondary}>
              View Expenses
            </Link>
          </div>
        </CollapsibleSection>
      ) : (
        <ModuleSummary title="Expenses" icon={Receipt} period={data.period.label} module="Expenses" />
      )}
      {data.mileage ? (
        <CollapsibleSection title="Mileage">
          <div className="flex items-center gap-3 text-xs">
            <Car className="size-5 text-subtle" strokeWidth={1.5} />
            <span className="flex-1 text-subtle">
              Pay period {data.period.label}: {data.mileage.count} approved trip{data.mileage.count === 1 ? "" : "s"}, {kmText(data.mileage.tenthKm)}, {dollars(data.mileage.cents)} to reimburse.
            </span>
            <Link href={`/mileage?person=${person.id}&period=${data.period.startYmd}`} className={buttonClass.secondary}>
              View Mileage
            </Link>
          </div>
        </CollapsibleSection>
      ) : (
        <ModuleSummary title="Mileage" icon={Car} period={data.period.label} module="Mileage" />
      )}

      <CollapsibleSection title="Payroll History">
        <EmptyState
          icon={<Banknote className="size-5" />}
          title="No payroll exports yet"
          detail="Exports of approved hours, earnings and reimbursements are listed here (Pending, Ready for Export, Exported, Partially Exported, Failed, Corrected) once a payroll provider is connected."
        />
      </CollapsibleSection>

      <p className="text-[11px] text-subtle">Bank accounts, tax file numbers, super, payslips and STP stay in your payroll software. ShiftNovi never stores them.</p>

      {editing && isAdmin && (
        <Drawer title="Edit payroll mapping" close={base} subtitle="Leave blank to use the company default.">
          <ActionForm action={savePersonMappings.bind(null, person.id)} submit="Save mapping">
            {data.rows.map((r) => (
              <Field key={r.key} label={r.label}>
                <input
                  name={`map.${r.key}`}
                  defaultValue={person.payrollMappings?.[r.key] ?? ""}
                  placeholder={r.source && r.source !== "person" ? (r.mapping ?? "") : "Payroll category"}
                  className={fieldClass}
                />
              </Field>
            ))}
          </ActionForm>
        </Drawer>
      )}
    </div>
  );
}
