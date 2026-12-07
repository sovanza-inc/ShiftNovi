import { Lock, ChevronDown } from "lucide-react";
import Link from "next/link";
import { Avatar, Badge, BackLink, cn } from "@/components/ui";
import { EMPLOYMENT_STATUSES, PERSON_TYPES, type PersonType, type ProfileTab } from "@/lib/people/rules";

const statusTone = { active: "success", pending_start: "info", on_leave: "warning", suspended: "danger", terminated: "neutral", inactive: "neutral" } as const;

/**
 * Person header and the horizontal profile tabs (spec 1.2: blue text and underline on the active tab, no vertical steps,
 * no repeated page heading). New people only have the Personal tab until they're saved.
 */
export function ProfileShell({
  person,
  tabs,
  current,
  children,
}: {
  person: {
    id?: string;
    firstName?: string;
    lastName?: string;
    code?: string;
    photoUrl?: string | null;
    personType: PersonType;
    employmentStatus?: keyof typeof EMPLOYMENT_STATUSES;
    jobTitle?: string | null;
  };
  tabs: readonly { key: ProfileTab; label: string }[];
  current: ProfileTab;
  children: React.ReactNode;
}) {
  const name = person.id ? `${person.firstName} ${person.lastName}` : `Add ${PERSON_TYPES[person.personType].label.split(" /")[0].toLowerCase()}`;
  return (
    <>
      <BackLink href="/people">People</BackLink>
      <div className="mb-4 flex flex-wrap items-center gap-3.5">
        {person.id ? <Avatar name={name} src={person.photoUrl} size={44} /> : null}
        <div className="min-w-0">
          <h1 className="text-2xl leading-[30px] font-semibold tracking-tight">{person.id ? name : `Add ${PERSON_TYPES[person.personType].label}`}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-subtle">
            <Badge tone="info" dot={false} className="gap-1">
              <Lock className="size-3" /> {PERSON_TYPES[person.personType].label}
            </Badge>
            {person.code && <span>ID {person.code}</span>}
            {person.jobTitle && <span>· {person.jobTitle}</span>}
            {person.employmentStatus && <Badge tone={statusTone[person.employmentStatus]}>{EMPLOYMENT_STATUSES[person.employmentStatus]}</Badge>}
          </div>
        </div>
      </div>
      <nav aria-label="Profile sections" className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map((t) => {
          const on = t.key === current;
          const enabled = !!person.id || t.key === "personal";
          return enabled ? (
            <Link
              key={t.key}
              href={person.id ? `/people/${person.id}/${t.key}` : "#"}
              aria-current={on ? "page" : undefined}
              className={cn("-mb-px border-b-2 px-3 py-2.5 text-[13px] whitespace-nowrap", on ? "border-primary font-semibold text-primary" : "border-transparent text-subtle hover:text-ink")}
            >
              {t.label}
            </Link>
          ) : (
            <span key={t.key} className="-mb-px border-b-2 border-transparent px-3 py-2.5 text-[13px] whitespace-nowrap text-faint" title="Save the personal details first">
              {t.label}
            </span>
          );
        })}
      </nav>
      {children}
    </>
  );
}

/** Light-blue section header used inside profile tabs. */
export function Section({ title, aside, children, className }: { title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("overflow-hidden rounded-card border border-line bg-white", className)}>
      <div className="flex items-center gap-2 border-b border-line-soft bg-pale/60 px-5 py-2.5">
        <h2 className="text-[13px] font-semibold text-navy">{title}</h2>
        <span className="flex-1" />
        {aside}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

/** A Section that can be collapsed (Payroll tab: "collapsible sections"). Open by default; no JavaScript needed. */
export function CollapsibleSection({ title, aside, children, open = true }: { title: string; aside?: React.ReactNode; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group overflow-hidden rounded-card border border-line bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-2 border-b border-line-soft bg-pale/60 px-5 py-2.5 [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-4 -rotate-90 text-navy transition group-open:rotate-0" aria-hidden />
        <h2 className="text-[13px] font-semibold text-navy">{title}</h2>
        <span className="flex-1" />
        {aside}
      </summary>
      <div className="p-5">{children}</div>
    </details>
  );
}
