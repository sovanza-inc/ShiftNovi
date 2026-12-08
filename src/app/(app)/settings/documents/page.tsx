import { Trash2 } from "lucide-react";
import { ActionForm, Badge, buttonClass, Card, CardHeader, Field, fieldClass, InfoCard, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { categoryUsage, ensureCategories, MAX_DOCUMENT_MB, REMINDER_DAYS } from "@/lib/documents";
import { documentRequirements, sites } from "@/db/schema";
import { asc } from "drizzle-orm";
import { SettingsTabs } from "../tabs";
import { addCategory, addRequirement, removeCategory, removeRequirement, setRequirementMode } from "./actions";

export const metadata = { title: "Document settings" };

/** D7: document categories and how reminders work. */
export default async function DocumentSettingsPage() {
  const { active } = await requireRole("admin");
  const { categories, usage, requirements, siteList } = await withTenant(active.tenantId, async (tx) => ({
    categories: await ensureCategories(tx, active.tenantId),
    usage: await categoryUsage(tx),
    requirements: await tx.select().from(documentRequirements).orderBy(asc(documentRequirements.createdAt)),
    siteList: await tx.select({ id: sites.id, name: sites.name }).from(sites).orderBy(asc(sites.name)),
  }));
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const siteName = new Map(siteList.map((s) => [s.id, s.name]));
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
        <Card>
          <CardHeader title="Required documents for rostering" />
          <p className="border-t border-line-soft px-4 pt-3 text-xs text-subtle">
            People need a current document of this kind to be rostered on the duties it applies to. <b>Warn</b> flags the shift on the roster; <b>Block</b> also stops it being saved, claimed or
            published.
          </p>
          {requirements.length > 0 && (
            <ul className="mt-3 border-t border-line-soft">
              {requirements.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 border-b border-line-soft px-4 py-2.5 text-[13px] text-ink last:border-0">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{r.name}</span>
                    <span className="block text-xs text-subtle">
                      {catName.get(r.categoryId)}
                      {r.docType ? ` · ${r.docType}` : ""} · {r.scope === "all" ? "All shifts" : r.scope === "site" ? `Site: ${siteName.get(r.siteId ?? "") ?? "removed"}` : `Role: ${r.role}`}
                    </span>
                  </span>
                  <form action={setRequirementMode.bind(null, r.id, r.mode === "block" ? "warn" : "block")}>
                    <button className="cursor-pointer" title={r.mode === "block" ? "Switch to warning only" : "Switch to blocking"}>
                      <Badge tone={r.mode === "block" ? "danger" : "warning"}>{r.mode === "block" ? "Blocks" : "Warns"}</Badge>
                    </button>
                  </form>
                  <form action={removeRequirement.bind(null, r.id)}>
                    <button className={buttonClass.ghostDanger} aria-label={`Remove ${r.name}`}>
                      <Trash2 className="size-4" />
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-line-soft p-4">
            <ActionForm action={addRequirement} submit="Add requirement">
              <Field label="What's required">
                <input name="name" placeholder="e.g. Working with Children Check" className={`${fieldClass} max-w-sm`} />
              </Field>
              <Field label="Category">
                <select name="categoryId" className={`${fieldClass} max-w-sm`} defaultValue={categories[0]?.id}>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="Document type or name (optional)"
                help="Only documents whose type or name matches count, e.g. “Working with Children Check”. Leave blank to accept any document in the category."
              >
                <input name="docType" className={`${fieldClass} max-w-sm`} />
              </Field>
              <Field label="Applies to">
                <select name="scope" className={`${fieldClass} max-w-sm`} defaultValue="all">
                  <option value="all">All shifts</option>
                  <option value="site">Shifts at one site</option>
                  <option value="role">Shifts with one role</option>
                </select>
              </Field>
              <Field label="Site (when “one site”)">
                <select name="siteId" className={`${fieldClass} max-w-sm`} defaultValue="">
                  <option value="">Choose a site</option>
                  {siteList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Shift role (when “one role”)" help="Matches the role on the shift, e.g. Childcare.">
                <input name="role" className={`${fieldClass} max-w-sm`} />
              </Field>
              <Field label="If it's missing or expired">
                <select name="mode" className={`${fieldClass} max-w-sm`} defaultValue="warn">
                  <option value="warn">Warn only</option>
                  <option value="block">Block rostering</option>
                </select>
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
