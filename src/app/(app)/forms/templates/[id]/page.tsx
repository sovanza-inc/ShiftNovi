import { asc, eq, isNotNull, ne } from "drizzle-orm";
import { Archive, Download, FileSpreadsheet, FileText, Send, UserPlus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink, Badge, buttonClass, Drawer, Notice, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { employees, formTemplates, sites, teams } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { requireModule } from "@/lib/modules";
import { ymdIn } from "@/lib/dates";
import { EMPLOYMENT_TYPES } from "@/lib/people/rules";
import { setTemplateStatus } from "../../actions";
import { AssignForm } from "./assign-form";
import { TemplateBuilder } from "./builder";

export const metadata = { title: "Form template" };

const STATUS = { draft: ["Draft", "neutral"], active: ["Published", "success"], archived: ["Archived", "neutral"] } as const;

/** Build or edit a form template (§17), publish it, and assign it. /forms/templates/new starts a blank one. */
export default async function TemplatePage({ params, searchParams }: PageProps<"/forms/templates/[id]">) {
  const { active } = await requireRole("manager");
  await requireModule(active.tenantId, "forms");
  const { id } = await params;
  const sp = await searchParams;
  const isNew = id === "new";
  if (!isNew && !/^[0-9a-f-]{36}$/.test(id)) notFound();

  const data = await withTenant(active.tenantId, async (tx) => {
    const [t] = isNew ? [null] : await tx.select().from(formTemplates).where(eq(formTemplates.id, id));
    if (!isNew && !t) return null;
    const [people, siteRows, teamRows, titles] = await sequential([
      tx.select({ id: employees.id, first: employees.firstName, last: employees.lastName }).from(employees).where(ne(employees.status, "inactive")).orderBy(asc(employees.firstName)),
      tx.select({ id: sites.id, name: sites.name }).from(sites).orderBy(asc(sites.name)),
      tx.select({ id: teams.id, name: teams.name }).from(teams).orderBy(asc(teams.name)),
      tx.selectDistinct({ t: employees.jobTitle }).from(employees).where(isNotNull(employees.jobTitle)),
    ]);
    return { t, people, siteRows, teamRows, titles };
  });
  if (!data) notFound();
  const { t } = data;
  const base = `/forms/templates/${id}`;

  return (
    <>
      <BackLink href="/forms?view=templates">Forms</BackLink>
      <PageHeader
        title={t ? t.name : "New form"}
        meta={
          t ? (
            <span className="flex items-center gap-2">
              <Badge tone={STATUS[t.status][1]}>{STATUS[t.status][0]}</Badge> Version {t.version} · {t.category}
            </span>
          ) : (
            "Add questions, then publish and assign it."
          )
        }
        actions={
          t && (
            <>
              {t.status !== "draft" && (
                <>
                  <a href={`/forms/export?template=${t.id}&format=pdf`} className={buttonClass.secondary} download>
                    <FileText className="size-4" /> PDF
                  </a>
                  <a href={`/forms/export?template=${t.id}&format=xlsx`} className={buttonClass.secondary} download>
                    <FileSpreadsheet className="size-4" /> Excel
                  </a>
                  <a href={`/forms/export?template=${t.id}`} className={buttonClass.secondary} download>
                    <Download className="size-4" /> CSV
                  </a>
                </>
              )}
              {t.status !== "active" && (
                <form action={setTemplateStatus.bind(null, t.id, "active")}>
                  <button className={buttonClass.primary}>
                    <Send className="size-4" /> Publish
                  </button>
                </form>
              )}
              {t.status === "active" && (
                <Link href={`${base}?assign=1`} scroll={false} className={buttonClass.primary}>
                  <UserPlus className="size-4" /> Assign
                </Link>
              )}
              {t.status === "active" && (
                <form action={setTemplateStatus.bind(null, t.id, "archived")}>
                  <button className={buttonClass.secondary}>
                    <Archive className="size-4" /> Archive
                  </button>
                </form>
              )}
            </>
          )
        }
      />
      {sp.saved && <Notice>Form saved.{t?.status === "draft" ? " Publish it when it's ready to assign." : ""}</Notice>}
      {sp.published && <Notice>Form published. You can assign it now.</Notice>}
      {sp.archived && <Notice tone="info">Form archived. No new occurrences are created; past submissions stay.</Notice>}
      {t?.status === "active" && (
        <p className="mb-4 text-xs text-subtle">Editing questions on a published form creates a new version. Forms already submitted keep the questions they were answered with.</p>
      )}
      <TemplateBuilder
        templateId={t?.id ?? null}
        initial={t?.fields ?? []}
        meta={{ name: t?.name ?? "", category: t?.category ?? "", description: t?.description ?? "", requiresApproval: t?.requiresApproval ?? false, approvalLevels: t?.approvalLevels ?? 1, onDemand: t?.onDemand ?? false }}
      />
      {t && sp.assign === "1" && t.status === "active" && (
        <Drawer title={`Assign ${t.name}`} close={base} subtitle="People get it in My forms (and the mobile app) and a notification.">
          <AssignForm
            templateId={t.id}
            today={ymdIn(new Date())}
            options={{
              people: data.people.map((p) => ({ value: p.id, label: `${p.first} ${p.last}` })),
              role: data.titles.filter((x) => x.t).map((x) => ({ value: x.t!, label: x.t! })),
              site: data.siteRows.map((s) => ({ value: s.id, label: s.name })),
              team: data.teamRows.map((s) => ({ value: s.id, label: s.name })),
              employment_type: Object.entries(EMPLOYMENT_TYPES).map(([value, label]) => ({ value, label })),
            }}
          />
        </Drawer>
      )}
    </>
  );
}
