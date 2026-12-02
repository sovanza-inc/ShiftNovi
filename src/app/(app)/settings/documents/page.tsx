import { Trash2 } from "lucide-react";
import { ActionForm, Badge, buttonClass, Card, CardHeader, Field, fieldClass, InfoCard, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { categoryUsage, ensureCategories, MAX_DOCUMENT_MB, REMINDER_DAYS } from "@/lib/documents";
import { SettingsTabs } from "../tabs";
import { addCategory, removeCategory } from "./actions";

export const metadata = { title: "Document settings" };

/** D7: document categories and how reminders work. */
export default async function DocumentSettingsPage() {
  const { active } = await requireRole("admin");
  const { categories, usage } = await withTenant(active.tenantId, async (tx) => ({ categories: await ensureCategories(tx, active.tenantId), usage: await categoryUsage(tx) }));
  const used = new Map(usage.map((u) => [u.categoryId, u.n]));

  return (
    <>
      <PageHeader title="Documents" meta="Categories for people's documents, and expiry reminders." />
      <SettingsTabs current="/settings/documents" role={active.role} />
      <div className="grid max-w-3xl gap-5">
        <Card>
          <CardHeader title="Categories" />
          <ul className="border-t border-line-soft">
            {categories.map((c) => (
              <li key={c.id} className="flex items-center gap-3 border-b border-line-soft px-4 py-2.5 text-[13px] text-ink last:border-0">
                <span className="flex-1">{c.name}</span>
                <span className="text-xs text-subtle">
                  {used.get(c.id) ?? 0} document{used.get(c.id) === 1 ? "" : "s"}
                </span>
                {c.builtIn ? (
                  <Badge tone="neutral" dot={false}>
                    Standard
                  </Badge>
                ) : !used.get(c.id) ? (
                  <form action={removeCategory.bind(null, c.id)}>
                    <button className={buttonClass.ghostDanger} aria-label={`Remove ${c.name}`}>
                      <Trash2 className="size-4" />
                    </button>
                  </form>
                ) : (
                  <Badge tone="info" dot={false}>
                    Custom
                  </Badge>
                )}
              </li>
            ))}
          </ul>
          <div className="border-t border-line-soft p-4">
            <ActionForm action={addCategory} submit="Add category">
              <Field label="New category">
                <input name="name" placeholder="e.g. Vehicle documents" className={`${fieldClass} max-w-sm`} />
              </Field>
            </ActionForm>
          </div>
        </Card>
        <InfoCard title="Expiry reminders">
          People, their managers and admins get reminders {REMINDER_DAYS.filter((d) => d > 0).join(", ")} days before a document expires, on the day, and when it&apos;s overdue. Confidential documents
          only remind admins. Uploads can be PDF, JPG, PNG, HEIC, DOCX or XLSX up to {MAX_DOCUMENT_MB} MB.
        </InfoCard>
      </div>
    </>
  );
}
