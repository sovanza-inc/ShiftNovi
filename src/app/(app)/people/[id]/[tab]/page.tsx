import { CalendarOff, Fingerprint, MapPin, ShieldAlert, Smartphone, Trash2, Wallet } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ActionForm, Badge, buttonClass, EmptyState, Field, fieldClass, Table, Td, Th, THead, Tr } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { fmtAgo, fmtDayMonth, fmtLongDate } from "@/lib/format";
import { planOf } from "@/lib/nav";
import { loadDocument, personDocuments } from "@/lib/documents";
import { listRequests, syncRequests } from "@/lib/forms";
import { loadPerson, type PersonProfile } from "@/lib/people";
import { PROFILE_TABS, type ProfileTab } from "@/lib/people/rules";
import { addAvailabilityPeriod, addRestriction, removeAvailabilityPeriod, removeRestriction, savePayroll } from "../../actions";
import { AvailabilityForm } from "../../availability-form";
import { DocumentsTab } from "../../documents-tab";
import type { FormsFilter } from "../../forms-subtab";
import { EmploymentForm } from "../../employment-form";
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
  const p = await withTenant(active.tenantId, (tx) => loadPerson(tx, active.tenantId, id));
  if (!p) notFound();
  // A tab that doesn't apply to this person type (e.g. Payroll for a student) falls back to Personal.
  if (!p.tabs.some((t) => t.key === tab)) redirect(`/people/${id}/personal`);
  const e = p.person;
  const today = ymdIn(new Date());
  const isAdmin = active.role === "admin";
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
      {tab === "pay" && <PayTab p={p} isAdmin={isAdmin} today={today} />}
      {tab === "availability" && <AvailabilityTab p={p} today={today} />}
      {tab === "access" && <AccessTab p={p} plan={planOf(p.tenant.planCode)} />}
      {tab === "payroll" && <PayrollTab p={p} isAdmin={isAdmin} />}
      {docs && (
        <DocumentsTab
          employeeId={id}
          data={docs.data}
          detail={docs.detail && docs.detail.employeeId === id ? docs.detail : null}
          adding={docParam === "new"}
          isAdmin={isAdmin}
          today={today}
          notice={sp.added ? "Document added." : sp.archived ? "Document archived." : undefined}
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

function PayTab({ p, isAdmin, today }: { p: PersonProfile; isAdmin: boolean; today: string }) {
  return (
    <div className="grid gap-5">
      <PayForm id={p.person.id} hourlyRate={p.person.hourlyRate} employmentType={p.person.employmentType} canEdit={isAdmin} today={today} />
      <Section title="Award, overtime and penalty rules">
        <EmptyState
          icon={<Wallet className="size-5" />}
          title="The award pay engine is the next major build"
          detail="Award and classification, multiple pay rates, ordinary-hours patterns, allowances, penalty rates and pay history need an agreed source of Australian award rules. Until then, timesheets use this base rate and the workspace's timesheet rules (Settings → Timesheet rules)."
        />
      </Section>
      <HistorySection p={p} actions={["person.pay"]} title="Pay conditions history" />
    </div>
  );
}

function AccessTab({ p, plan }: { p: PersonProfile; plan: "nfc" | "mobile" | "zkteco" }) {
  return (
    <div className="grid gap-5">
      {plan === "zkteco" && (
        <Section title="ZKTeco terminal access" aside={<Fingerprint className="size-4 text-navy" />}>
          {p.pins.length === 0 ? (
            <p className="text-xs text-subtle">
              Not linked to a terminal user yet. Enrol them on the terminal with Person ID <b className="font-mono text-ink">{p.person.code}</b> as the user number, then link it under{" "}
              <Link href="/devices" className={buttonClass.link}>
                Devices
              </Link>
              .
            </p>
          ) : (
            <Table>
              <THead>
                <Th>Terminal</Th>
                <Th>User number</Th>
                <Th>Name on terminal</Th>
              </THead>
              <tbody>
                {p.pins.map((x) => (
                  <Tr key={`${x.deviceId}${x.pin}`}>
                    <Td>
                      <Link href={`/devices/${x.deviceId}`} className="hover:text-primary">
                        {x.device}
                      </Link>
                    </Td>
                    <Td className="font-mono">{x.pin}</Td>
                    <Td>{x.name ?? "—"}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Section>
      )}
      {plan !== "nfc" && (
        <Section title="App and web access" aside={<Smartphone className="size-4 text-navy" />}>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {p.login ? (
              <>
                <Badge tone="success">Active</Badge>
                <span className="text-ink">{p.login.email}</span>
                <span className="text-subtle">Last sign-in {p.login.lastLoginAt ? fmtAgo(p.login.lastLoginAt) : "never"}</span>
              </>
            ) : (
              <>
                <Badge tone="neutral">Not invited</Badge>
                <span className="text-subtle">They can&apos;t sign in yet.</span>
                <Link href="/settings/users?invite=1" className={buttonClass.row}>
                  Invite to ShiftNovi
                </Link>
              </>
            )}
          </div>
          <p className="mt-3 flex items-center gap-2 text-[11px] text-subtle">
            <MapPin className="size-3.5" /> Clock-in from a phone or browser uses the site geofences and the organisation&apos;s location settings (Settings → Privacy & location). Per-person
            overrides, photo checks and offline clocking arrive with the iOS and Android apps.
          </p>
        </Section>
      )}
      {plan === "nfc" && (
        <Section title="NFC access" aside={<CalendarOff className="size-4 text-navy" />}>
          <p className="text-xs text-subtle">NFC tags and cards are part of the NFC Clock-In build step (waiting on the site-tag vs card decision).</p>
        </Section>
      )}
    </div>
  );
}

function PayrollTab({ p, isAdmin }: { p: PersonProfile; isAdmin: boolean }) {
  return (
    <div className="grid gap-5">
      <Section title="Payroll integration">
        <div className="mb-4 flex flex-wrap items-center gap-3 text-xs">
          <Badge tone="neutral">Not connected</Badge>
          <span className="text-subtle">Connect Xero, MYOB or QuickBooks under Integrations to sync and map this person.</span>
        </div>
        <ActionForm action={savePayroll} submit="Save payroll ID" className="max-w-md">
          <input type="hidden" name="id" value={p.person.id} />
          <Field label="External payroll employee ID" help="The employee's ID in your payroll software. It doesn't need to match the Person ID.">
            <input name="payrollExternalId" defaultValue={p.person.payrollExternalId ?? ""} disabled={!isAdmin} className={fieldClass} />
          </Field>
        </ActionForm>
      </Section>
      <p className="text-[11px] text-subtle">
        Started {p.person.startedOn ? fmtLongDate(new Date(`${p.person.startedOn}T12:00:00Z`)) : "—"}. Bank, tax, super and payslips stay in your payroll software.
      </p>
    </div>
  );
}
