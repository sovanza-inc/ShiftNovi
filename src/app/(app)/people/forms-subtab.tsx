import { CircleCheck, ClipboardList, Clock, ChevronRight, ExternalLink } from "lucide-react";
import Link from "next/link";
import { Badge, cn, EmptyState } from "@/components/ui";
import { type FormRequestRow, STATUS_LABEL, summarise } from "@/lib/forms";
import { statusTone } from "@/lib/forms/labels";
import { fmtLongDate } from "@/lib/format";
import { Section } from "./profile-shell";

const day = (ymd: string | null) => (ymd ? fmtLongDate(new Date(`${ymd}T12:00:00Z`)) : "—");
export type FormsFilter = "all" | "completed" | "pending";

/**
 * People → Documents & Forms → Forms (§13–16): summary cards that filter the list, the person's assigned forms and history.
 * An overview only: building, assigning and reviewing happen in the main Forms module ("View Forms").
 */
export function FormsSubTab({ employeeId, rows, filter }: { employeeId: string; rows: FormRequestRow[]; filter: FormsFilter }) {
  const live = rows.filter((r) => r.status !== "cancelled");
  const s = summarise(live);
  const shown = filter === "all" ? live : live.filter((r) => r.bucket === filter);
  const base = `/people/${employeeId}/documents?view=forms`;
  const cards = [
    { key: "all" as const, label: "Assigned", value: s.assigned, icon: ClipboardList, tone: "bg-pale text-primary" },
    { key: "completed" as const, label: "Completed", value: s.completed, icon: CircleCheck, tone: "bg-success-soft text-success" },
    { key: "pending" as const, label: s.overdue ? `Pending (${s.overdue} overdue)` : "Pending", value: s.pending, icon: Clock, tone: "bg-warning-soft text-warning" },
  ];

  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {cards.map((c) => (
          <Link
            key={c.key}
            href={c.key === "all" ? base : `${base}&f=${c.key}`}
            scroll={false}
            aria-current={filter === c.key ? "true" : undefined}
            className={cn("flex items-center gap-3 rounded-card border bg-white px-4 py-3 hover:border-primary", filter === c.key ? "border-primary ring-2 ring-primary/15" : "border-line")}
          >
            <span className={`flex size-9 items-center justify-center rounded-md ${c.tone}`}>
              <c.icon className="size-4" />
            </span>
            <span>
              <span className="block text-[22px] leading-7 font-semibold text-ink">{c.value}</span>
              <span className="text-xs text-subtle">{c.label}</span>
            </span>
          </Link>
        ))}
      </div>
      <Section
        title="Assigned forms"
        aside={
          <Link href={`/forms?person=${employeeId}`} className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
            View Forms <ExternalLink className="size-3.5" />
          </Link>
        }
      >
        {shown.length === 0 ? (
          <EmptyState icon={<ClipboardList className="size-5" />} title={live.length ? "No forms in this view" : "No forms assigned"} detail="Forms are assigned from the Forms module." />
        ) : (
          <ul className="-mx-5 -my-2">
            {shown.map((r) => (
              <li key={r.id} className="border-b border-line-soft last:border-0">
                <Link href={`/forms/submissions/${r.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-canvas">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-pale text-primary">
                    <ClipboardList className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-ink">{r.name}</span>
                    <span className="block truncate text-[11px] text-subtle">
                      {r.category} · Assigned {day(r.occurrence)} · Due {day(r.dueDate)}
                      {r.submittedAt ? ` · Submitted ${fmtLongDate(r.submittedAt)}` : ""}
                    </span>
                  </span>
                  <Badge tone={statusTone(r.status)}>{STATUS_LABEL[r.status]}</Badge>
                  <ChevronRight className="size-4 text-subtle" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
