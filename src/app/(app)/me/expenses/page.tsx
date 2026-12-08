import { Paperclip, Receipt } from "lucide-react";
import { ActionForm, Badge, buttonClass, Card, CardHeader, EmptyState, Field, fieldClass, NotLinked, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { ACCEPT } from "@/lib/documents/rules";
import { CLAIM_STATUS, dollars, ensureExpenseCategories, listClaims, MAX_RECEIPTS, totals } from "@/lib/expenses";
import { fmtDay } from "@/lib/format";
import { requireModule } from "@/lib/modules";
import { myEmployee } from "@/lib/people/employee";
import { submitClaim, withdrawClaim } from "./actions";

export const metadata = { title: "My expenses" };

/** Staff view of Expenses (spec §7.6): submit a claim with receipts, and follow its status. */
export default async function MyExpensesPage() {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "expenses");
  const today = ymdIn(new Date());
  const data = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return null;
    return { categories: await ensureExpenseCategories(tx, active.tenantId), claims: await listClaims(tx, { employeeId: me.e.id }) };
  });
  if (!data) return <NotLinked />;
  const t = totals(data.claims);

  return (
    <>
      <PageHeader
        title="My expenses"
        meta={t.submitted.count ? `${t.submitted.count} claim${t.submitted.count === 1 ? "" : "s"} awaiting approval (${dollars(t.submitted.cents)})` : "Claim back money you spent for work"}
      />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="overflow-hidden">
          <CardHeader title="Your claims" />
          {data.claims.length === 0 ? (
            <EmptyState icon={<Receipt className="size-5" />} title="No claims yet" detail="Submit your first claim with the form. Your manager will approve or reject it." />
          ) : (
            <ul className="border-t border-line-soft">
              {data.claims.map((c) => (
                <li key={c.id} className="flex flex-wrap items-start gap-3 border-b border-line-soft px-4 py-3 text-[13px] last:border-0">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink">{c.description}</span>
                    <span className="text-xs text-subtle">
                      {fmtDay(c.spentOn)} · {c.category}
                      {c.merchant ? ` · ${c.merchant}` : ""}
                      {c.receipts > 0 && (
                        <span className="ml-2 inline-flex items-center gap-0.5">
                          <Paperclip className="size-3" /> {c.receipts}
                        </span>
                      )}
                    </span>
                    {c.status === "rejected" && c.decisionNote && <span className="mt-1 block text-xs text-danger">Rejected: {c.decisionNote}</span>}
                  </span>
                  <span className="font-semibold text-ink">{dollars(c.amountCents)}</span>
                  <Badge tone={CLAIM_STATUS[c.status].tone}>{CLAIM_STATUS[c.status].label}</Badge>
                  {c.status === "submitted" && (
                    <form action={withdrawClaim.bind(null, c.id)}>
                      <button className={buttonClass.secondary}>Withdraw</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="New claim" />
          <div className="border-t border-line-soft p-4">
            <ActionForm action={submitClaim} submit="Submit claim">
              <Field label="Category">
                <select name="categoryId" className={fieldClass} defaultValue="">
                  <option value="" disabled>
                    Choose…
                  </option>
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Amount (AUD)">
                <input name="amount" type="number" min="0.01" step="0.01" inputMode="decimal" className={fieldClass} />
              </Field>
              <Field label="Date spent">
                <input name="spentOn" type="date" max={today} defaultValue={today} className={fieldClass} />
              </Field>
              <Field label="Shop or supplier (optional)">
                <input name="merchant" maxLength={80} className={fieldClass} />
              </Field>
              <Field label="What was it for?">
                <input name="description" maxLength={200} placeholder="e.g. Fuel for the van" className={fieldClass} />
              </Field>
              <Field label={`Receipts (up to ${MAX_RECEIPTS})`}>
                <input name="receipt" type="file" multiple accept={ACCEPT} className="text-xs" />
              </Field>
              <p className="text-[11px] text-subtle">On a phone you can take a photo of the receipt. JPG, PNG, HEIC or PDF, up to 10 MB each.</p>
            </ActionForm>
          </div>
        </Card>
      </div>
    </>
  );
}
