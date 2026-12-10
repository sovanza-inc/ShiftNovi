import { ShieldAlert, Trash2, Wallet } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ActionForm, Badge, buttonClass, EmptyState, Field, fieldClass, Table, Td, Th, THead, Tr } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { fmtAgo, fmtDayMonth } from "@/lib/format";
import { planOf } from "@/lib/nav";
import { loadDocument, personDocuments, personRequests } from "@/lib/documents";
import { listRequests, syncRequests } from "@/lib/forms";
import { loadAccess } from "@/lib/mobile";
import { loadPayroll } from "@/lib/payroll";
import { loadPerson, type PersonProfile } from "@/lib/people";
import { PROFILE_TABS, type ProfileTab } from "@/lib/people/rules";
import { addAvailabilityPeriod, addRestriction, removeAvailabilityPeriod, removeRestriction } from "../../actions";
import { AvailabilityForm } from "../../availability-form";
import { AccessTab } from "../../access-tab";
import { PayrollTab } from "../../payroll-tab";
import { DocumentsTab } from "../../documents-tab";
import type { FormsFilter } from "../../forms-subtab";
import { EmploymentForm } from "../../employment-form";
import { PAY_FIELD_LABELS, PAY_STATUS, payChecks, withDefaults } from "@/lib/people/pay";
import { applyDueRates, BASELINE_DATE, describeChanges, listRateChanges, type RateChange } from "@/lib/people/rates-db";
import { PayForm } from "../../pay-form";
import { PersonalForm } from "../../personal-form";
import { ProfileShell, Section } from "../../profile-shell";

export const metadata = { title: "Person" };

/** A person's profile, one horizontal tab at a time (lead spec, People module). */
export default async function PersonTabPage({ params, searchParams }: PageProps<"/people/[id]/[tab]">) {
  const { active } = await requireRole("manager");
  const { id, tab } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id) || !PROFILE_TABS.some((t) => t.key === tab)) notFound();
  const today = ymdIn(new Date());
  const [p, rates] = await withTenant(active.tenantId, async (tx) => {
    // A scheduled rate takes effect on its day: bring current rates up to date before showing them.
    await applyDueRates(tx, today);
    return [await loadPerson(tx, active.tenantId, id), tab === "pay" ? await listRateChanges(tx, id) : []] as const;
  });
  if (!p) notFound();
  // A tab that doesn't apply to this person type (e.g. Payroll for a student) falls back to Personal.
  if (!p.tabs.some((t) => t.key === tab)) redirect(`/people/${id}/personal`);
  const e = p.person;
  const isAdmin = active.role === "admin";
  const payroll = tab === "payroll" ? await withTenant(active.tenantId, (tx) => loadPayroll(tx, active.tenantId, e)) : null;
  const access = tab === "access" ? await withTenant(active.tenantId, (tx) => loadAccess(tx, active.tenantId, e)) : null;
  const docParam = typeof sp.doc === "string" ? sp.doc : null;
  const docs =
    tab === "documents"
      ? await withTenant(active.tenantId, async (tx) => {
          const viewer = { role: active.role, employeeId: null };
          const formsOn = p.tabs.find((t) => t.key === "documents")?.label === "Documents & Forms";
          if (formsOn) await syncRequests(tx, active.tenantId, today);
          return {
            forms: formsOn ? { rows: await listRequests(tx, today, { employeeId: id }), filter: (sp.f === "completed" || sp.f === "pending" ? sp.f : "all") as FormsFilter } : null,
            data: await personDocuments(tx, active.tenantId, id, viewer, today),
            requests: await personRequests(tx, id),
            detail: docParam && /^[0-9a-f-]{36}$/.test(docParam) ? await loadDocument(tx, docParam, viewer) : null,
          };
        })
      : null;

  return (
    <ProfileShell person={e} tabs={p.tabs} current={tab as ProfileTab}>
      {tab === "personal" && (
        <PersonalForm
          today={today}
          v={{
            id: e.id,
            personType: e.personType,
            firstName: e.firstName,
            lastName: e.lastName,
            code: e.code,
            email: e.email,
            phone: e.phone,
            dateOfBirth: e.dateOfBirth,
            gender: e.gender,
            photoUrl: e.photoUrl,
            emergencyName: e.emergencyName,
            emergencyRelationship: e.emergencyRelationship,
            emergencyPhone: e.emergencyPhone,
          }}
        />
      )}
      {tab === "employment" && (
        <>
          <EmploymentForm
            today={today}
            v={{
              id: e.id,
              employmentType: e.employmentType,
              fixedTerm: e.fixedTerm,
              jobTitle: e.jobTitle,
              employmentStatus: e.employmentStatus,
              startedOn: e.startedOn,
              endDate: e.endDate,
              siteId: e.siteId,
              additionalSiteIds: e.additionalSiteIds,
              teamId: e.teamId,
              additionalTeamIds: e.additionalTeamIds,
              managerId: e.managerId,
              secondaryManagerId: e.secondaryManagerId,
              probationMonths: e.probationMonths,
              probationEnd: e.probationEnd,
              apprentice: e.apprentice,
              tags: e.tags,
              systemAccessDate: e.systemAccessDate,
            }}
            sites={p.sites}
            teams={p.teams}
            staff={p.staff.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}` }))}
            jobTitles={p.jobTitles}
            tagOptions={p.tagOptions}
          />
          <HistorySection p={p} actions={["person.create", "person.employment"]} title="Employment history" />
        </>
      )}
      {tab === "pay" && <PayTab p={p} isAdmin={isAdmin} today={today} rates={rates} />}
      {tab === "availability" && <AvailabilityTab p={p} today={today} />}
      {access && <AccessTab person={e} access={access} pins={p.pins} plan={planOf(p.tenant.planCode)} isAdmin={isAdmin} />}
      {payroll && <PayrollTab person={e} data={payroll} isAdmin={isAdmin} editing={sp.map === "1"} notice={sp.mapped ? "Payroll mapping saved." : undefined} />}
      {docs && (
        <DocumentsTab
          employeeId={id}
          data={docs.data}
          requests={docs.requests}
          requesting={docParam === "request"}
          detail={docs.detail && docs.detail.employeeId === id ? docs.detail : null}
          adding={docParam === "new"}
          bulk={docParam === "bulk"}
          isAdmin={isAdmin}
          today={today}
          notice={sp.bulk ? "Documents uploaded." : sp.added ? "Document added." : sp.archived ? "Document archived." : undefined}
          rejecting={sp.reject === "1"}
          rejectError={sp.error === "reason"}
          forms={docs.forms}
          view={sp.view === "forms" ? "forms" : "documents"}
        />
      )}
    </ProfileShell>
  );
}

const fieldLabel: Record<string, string> = {
  employmentType: "Employment type",
  employmentStatus: "Status",
  fixedTerm: "Fixed-term",
  jobTitle: "Job title",
  startedOn: "Start date",
  endDate: "End date",
  siteId: "Primary site",
  additionalSiteIds: "Additional sites",
  teamId: "Team",
  additionalTeamIds: "Additional teams",
  managerId: "Reporting manager",
  secondaryManagerId: "Secondary manager",
  probationMonths: "Probation length",
  probationEnd: "Probation end",
  apprentice: "Apprentice / trainee",
  tags: "Tags",
  systemAccessDate: "System access date",
  hourlyRate: "Base hourly rate",
  ...PAY_FIELD_LABELS,
  regularAvailability: "Regular availability",
  shiftPreferences: "Shift preferences",
};

/** Read-only change history (spec 2.10 / 3.10 / Availability): what changed, from and to, who, when, effective date. */
function HistorySection({ p, actions, title }: { p: PersonProfile; actions: string[]; title: string }) {
  const names = new Map([...p.sites.map((s) => [s.id, s.name] as const), ...p.teams.map((t) => [t.id, t.name] as const), ...p.staff.map((s) => [s.id, `${s.firstName} ${s.lastName}`] as const)]);
  const show = (v: unknown): string => {
    if (v === null || v === undefined || v === "") return "—";
    if (Array.isArray(v)) return v.map(show).join(", ") || "—";
    if (typeof v === "string") return names.get(v) ?? v.replaceAll("_", " ");
    if (typeof v === "boolean") return v ? "Yes" : "No";
    if (typeof v === "object") return "Updated";
    return String(v);
  };
  const rows = p.history
    .filter((h) => actions.includes(h.action))
    .flatMap((h) => {
      const m = (h.meta ?? {}) as { changes?: Record<string, { from: unknown; to: unknown }>; effective?: string };
      return Object.entries(m.changes ?? {})
        .filter(([k]) => fieldLabel[k])
        .map(([k, c]) => ({ at: h.at, actor: h.actor, effective: m.effective, field: fieldLabel[k], from: h.action === "person.create" ? "—" : show(c.from), to: show(c.to) }));
    });
  return (
    <Section title={title} className="mt-5">
      {rows.length === 0 ? (
        <p className="text-xs text-subtle">No changes recorded yet.</p>
      ) : (
        <Table>
          <THead>
            <Th>Effective</Th>
            <Th>Change</Th>
            <Th>Previous</Th>
            <Th>New</Th>
            <Th>Changed by</Th>
          </THead>
          <tbody>
            {rows.slice(0, 15).map((r, i) => (
              <Tr key={i}>
                <Td>{r.effective ? fmtDayMonth(r.effective) : "—"}</Td>
                <Td>{r.field}</Td>
                <Td className="max-w-48 truncate text-subtle">{r.from}</Td>
                <Td className="max-w-48 truncate">{r.to}</Td>
                <Td className="text-subtle">
                  {r.actor ?? "System"} · {fmtAgo(r.at)}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </Section>
  );
}

function AvailabilityTab({ p, today }: { p: PersonProfile; today: string }) {
  const e = p.person;
  const status = (start: string) => (start <= today ? <Badge tone="success">Active</Badge> : <Badge tone="info">Upcoming</Badge>);
  return (
    <div className="grid gap-5">
      <AvailabilityForm id={e.id} regular={e.regularAvailability} preferences={e.shiftPreferences} today={today} />

      <Section title="Temporary availability" aside={<span className="text-[11px] text-subtle">Overrides regular availability for the dates below, then lapses.</span>}>
        {p.periods.length > 0 && (
          <Table className="mb-4">
            <THead>
              <Th>From</Th>
              <Th>Until</Th>
              <Th>Type</Th>
              <Th>Details</Th>
              <Th>Status</Th>
              <Th />
            </THead>
            <tbody>
              {p.periods.map((x) => (
                <Tr key={x.id}>
                  <Td>{fmtDayMonth(x.startDate)}</Td>
                  <Td>{fmtDayMonth(x.endDate)}</Td>
                  <Td>{x.type === "unavailable" ? <Badge tone="danger">Unavailable</Badge> : <Badge tone="info">Modified hours</Badge>}</Td>
                  <Td className="text-subtle">{x.details ?? "—"}</Td>
                  <Td>{status(x.startDate)}</Td>
                  <Td className="text-right">
                    <form action={removeAvailabilityPeriod.bind(null, e.id, x.id)}>
                      <button aria-label="Remove period" className="rounded p-1.5 text-subtle hover:bg-danger-soft hover:text-danger">
                        <Trash2 className="size-4" />
                      </button>
                    </form>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        <ActionForm action={addAvailabilityPeriod} submit="Add availability" className="grid-cols-1 md:grid-cols-4 md:items-end">
          <input type="hidden" name="id" value={e.id} />
          <Field label="From">
            <input type="date" name="startDate" min={today} required className={fieldClass} />
          </Field>
          <Field label="Until">
            <input type="date" name="endDate" min={today} required className={fieldClass} />
          </Field>
          <Field label="Type">
            <select name="type" className={fieldClass}>
              <option value="unavailable">Unavailable</option>
              <option value="modified">Modified hours</option>
            </select>
          </Field>
          <Field label="Details">
            <input name="details" placeholder="e.g. Available 9:00 AM – 1:00 PM" className={fieldClass} />
          </Field>
        </ActionForm>
      </Section>

      <Section
        title="Upcoming approved leave"
        aside={
          <Link href="/leave?status=approved" className={buttonClass.link}>
            View leave →
          </Link>
        }
      >
        {p.leave.length === 0 ? (
          <p className="text-xs text-subtle">No upcoming approved leave. Approved leave from the Leave module appears here and on the roster.</p>
        ) : (
          <Table>
            <THead>
              <Th>From</Th>
              <Th>Until</Th>
              <Th>Leave type</Th>
              <Th>Status</Th>
            </THead>
            <tbody>
              {p.leave.map((l) => (
                <Tr key={l.id}>
                  <Td>{fmtDayMonth(l.start)}</Td>
                  <Td>{fmtDayMonth(l.end)}</Td>
                  <Td>{l.type}</Td>
                  <Td>
                    <Badge tone="success">Approved</Badge>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Section>

      <Section title="Work restrictions" aside={<ShieldAlert className="size-4 text-navy" />}>
        {e.workRestrictions.length > 0 && (
          <ul className="mb-4 grid gap-2">
            {e.workRestrictions.map((r) => (
              <li key={r.id} className="flex items-center gap-3 rounded-md border border-line px-3 py-2 text-xs">
                <Badge tone={r.mode === "block" ? "danger" : "warning"}>{r.mode === "block" ? "Blocks rostering" : "Warning only"}</Badge>
                <span className="flex-1 text-ink">{r.text}</span>
                <span className="text-subtle">
                  {r.from ? fmtDayMonth(r.from) : "Now"} – {r.until ? fmtDayMonth(r.until) : "no expiry"}
                </span>
                <form action={removeRestriction.bind(null, e.id, r.id)}>
                  <button aria-label="Remove restriction" className="rounded p-1 text-subtle hover:bg-danger-soft hover:text-danger">
                    <Trash2 className="size-4" />
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <ActionForm action={addRestriction} submit="Add restriction" className="grid-cols-1 md:grid-cols-4 md:items-end">
          <input type="hidden" name="id" value={e.id} />
          <Field label="Restriction" className="md:col-span-2">
            <input name="text" required placeholder="e.g. Student visa: max 48 hours per fortnight" className={fieldClass} />
          </Field>
          <Field label="From">
            <input type="date" name="from" className={fieldClass} />
          </Field>
          <Field label="Expires">
            <input type="date" name="until" className={fieldClass} />
          </Field>
          <Field label="When rostering">
            <select name="mode" className={fieldClass}>
              <option value="block">Block (legally required)</option>
              <option value="warn">Warn only</option>
            </select>
          </Field>
        </ActionForm>
      </Section>

      <HistorySection p={p} actions={["person.availability"]} title="Availability history" />
    </div>
  );
}

function PayTab({ p, isAdmin, today, rates }: { p: PersonProfile; isAdmin: boolean; today: string; rates: RateChange[] }) {
  const conditions = withDefaults(p.person.payConditions);
  const { status, checks } = payChecks({ hourlyRate: p.person.hourlyRate ? Number(p.person.hourlyRate) : null, employmentType: p.person.employmentType, conditions });
  const tone = { validated: "success", warning: "warning", action_required: "danger", pending_review: "info" } as const;
  return (
    <div className="grid gap-5">
      <PayForm id={p.person.id} hourlyRate={p.person.hourlyRate} employmentType={p.person.employmentType} conditions={conditions} canEdit={isAdmin} today={today} />
      <Section title="Rate history">
        {rates.length === 0 ? (
          <p className="text-xs text-subtle">No rate changes recorded yet. When the base rate changes it appears here with the date it takes effect, and earlier rates are kept.</p>
        ) : (
          <ul className="divide-y divide-line-soft text-xs">
            {describeChanges(rates, today).map((r) => (
              <li key={r.effectiveFrom} className="flex flex-wrap items-center gap-3 py-2">
                <span className="w-32 text-ink">{r.effectiveFrom === BASELINE_DATE ? "Before the first change" : `From ${r.effectiveFrom}`}</span>
                <span className="font-medium text-ink">${r.hourlyRate.toFixed(2)}/h</span>
                <Badge tone={r.status === "scheduled" ? "info" : r.status === "current" ? "success" : "neutral"}>{r.status === "scheduled" ? "Scheduled" : r.status === "current" ? "Current" : "Past"}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Advanced rules: overtime, penalties and breaks">
        <EmptyState
          icon={<Wallet className="size-5" />}
          title="Waiting on the award pay engine"
          detail="Overtime tiers, Saturday, Sunday and public holiday penalties, shift loadings, split shifts, break penalties and rest rules need an agreed source of Australian award rules. Until then, timesheets use the base rate and the workspace's timesheet rules (Settings → Timesheet rules)."
        />
      </Section>
      <Section title="Compliance and validation" aside={<Badge tone={tone[status]}>{PAY_STATUS[status]}</Badge>}>
        <ul className="grid gap-2 text-xs">
          {checks.length === 0 && <li className="text-subtle">No issues found in the details entered.</li>}
          {checks.map((c, i) => (
            <li key={i} className={c.level === "action" ? "text-danger" : c.level === "warning" ? "text-warning" : "text-subtle"}>
              {c.level === "action" ? "Action needed: " : c.level === "warning" ? "Check: " : ""}
              {c.text}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[11px] text-subtle">This checks the details entered. It is not a guarantee of compliance with any award.</p>
      </Section>
      <HistorySection p={p} actions={["person.pay"]} title="Pay conditions history" />
    </div>
  );
}
