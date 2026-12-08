import { Trash2 } from "lucide-react";
import { ActionForm, Badge, buttonClass, Card, CardHeader, Field, fieldClass, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { expenseClaims } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { ensureExpenseCategories } from "@/lib/expenses";
import { SettingsTabs } from "../tabs";
import { addExpenseCategory, removeExpenseCategory } from "./actions";

export const metadata = { title: "Expense settings" };

/** Expense categories. */
export default async function ExpenseSettingsPage() {
  const { active } = await requireRole("admin");
  const [categories, claims] = await withTenant(active.tenantId, async (tx) =>
    sequential([ensureExpenseCategories(tx, active.tenantId), tx.select({ categoryId: expenseClaims.categoryId }).from(expenseClaims)]),
  );
  const used = new Map<string, number>();
  for (const c of claims) used.set(c.categoryId, (used.get(c.categoryId) ?? 0) + 1);

  return (
    <>
      <PageHeader title="Expenses" meta="The categories people choose from when they claim." />
      <SettingsTabs current="/settings/expenses" role={active.role} />
      <div className="grid max-w-3xl gap-5">
        <Card>
          <CardHeader title="Categories" />
          <ul className="border-t border-line-soft">
            {categories.map((c) => (
              <li key={c.id} className="flex items-center gap-3 border-b border-line-soft px-4 py-2.5 text-[13px] text-ink last:border-0">
                <span className="flex-1">{c.name}</span>
                <span className="text-xs text-subtle">
                  {used.get(c.id) ?? 0} claim{used.get(c.id) === 1 ? "" : "s"}
                </span>
                {c.builtIn ? (
                  <Badge tone="neutral" dot={false}>
                    Standard
                  </Badge>
                ) : !used.get(c.id) ? (
                  <form action={removeExpenseCategory.bind(null, c.id)}>
                    <button className={buttonClass.ghostDanger} aria-label={`Remove ${c.name}`}>
                      <Trash2 className="size-4" />
                    </button>
                  </form>
                ) : (
                  <span className="text-xs text-subtle">In use</span>
                )}
              </li>
            ))}
          </ul>
          <div className="border-t border-line-soft p-4">
            <ActionForm action={addExpenseCategory} submit="Add category">
              <Field label="New category">
                <input name="name" maxLength={60} className={`${fieldClass} max-w-sm`} />
              </Field>
            </ActionForm>
          </div>
        </Card>
      </div>
    </>
  );
}
