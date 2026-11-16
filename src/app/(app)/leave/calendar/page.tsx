import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { buttonClass, Card, cn, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { sites } from "@/db/schema";
import { leaveBetween } from "@/lib/leave";
import { addDays } from "@/lib/leave-calc";
import { mondayOf, ymdIn } from "@/lib/roster";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Leave calendar" };

const monthLabel = (ym: string) => new Intl.DateTimeFormat("en-AU", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ym}-15T12:00:00Z`));
const shiftMonth = (ym: string, n: number) => {
  const d = new Date(`${ym}-15T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};

/** Figma L4: month calendar of approved and pending leave (the same data as the roster overlay). */
export default async function LeaveCalendarPage({ searchParams }: PageProps<"/leave/calendar">) {
  const { active } = await requireRole("manager");
  const sp = await searchParams;
  const today = ymdIn(new Date());
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : today.slice(0, 7);
  const filter = typeof sp.site === "string" && /^[0-9a-f-]{36}$/.test(sp.site) ? sp.site : "";
  const first = `${month}-01`;
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const gridStart = mondayOf(first);
  const weeks = Math.ceil((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${gridStart}T00:00:00Z`)) / 86400_000 / 7 + 1 / 7);
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(gridStart, i));

  const [siteRows, spans] = await withTenant(active.tenantId, (tx) =>
    sequential([tx.select({ id: sites.id, name: sites.name }).from(sites).orderBy(sites.name), leaveBetween(tx, days[0], days.at(-1)!, { siteId: filter || undefined })]),
  );
  const q = (extra: Record<string, string>) => `/leave/calendar?${new URLSearchParams({ month, ...(filter ? { site: filter } : {}), ...extra })}`;
  const siteName = siteRows.find((s) => s.id === filter)?.name ?? "All sites";

  return (
    <>
      <PageHeader
        title="Leave calendar"
        meta={`${monthLabel(month)} · ${siteName}`}
        actions={
          <>
            <Link href="/leave" className={buttonClass.secondary}>
              Requests
            </Link>
            <span className="flex items-center">
              <Link href={q({ month: shiftMonth(month, -1) })} aria-label="Previous month" className="rounded-md p-2 text-subtle hover:bg-white">
                <ChevronLeft className="size-4" />
              </Link>
              <Link href={`/leave/calendar${filter ? `?site=${filter}` : ""}`} className={buttonClass.secondary}>
                Today
              </Link>
              <Link href={q({ month: shiftMonth(month, 1) })} aria-label="Next month" className="rounded-md p-2 text-subtle hover:bg-white">
                <ChevronRight className="size-4" />
              </Link>
            </span>
          </>
        }
      />
      <nav className="mb-4 flex flex-wrap gap-2 text-xs" aria-label="Filter by site">
        {[{ id: "", name: "All sites" }, ...siteRows].map((s) => (
          <Link
            key={s.id}
            href={`/leave/calendar?${new URLSearchParams({ month, ...(s.id ? { site: s.id } : {}) })}`}
            className={cn("rounded-md border px-3 py-1.5", filter === s.id ? "border-pale bg-pale font-medium text-navy" : "border-line bg-white text-ink hover:bg-canvas")}
          >
            {s.name}
          </Link>
        ))}
      </nav>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <div className="grid min-w-[840px] grid-cols-7">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d, i) => (
              <div key={d} className={cn("border-b border-line-soft px-3 py-2.5 text-xs text-subtle", i >= 5 && "bg-canvas/60")}>
                {d}
              </div>
            ))}
            {days.map((d, i) => {
              const inMonth = d.startsWith(month);
              const on = spans.filter((s) => s.startDate <= d && s.endDate >= d);
              const approved = on.filter((s) => s.status === "approved");
              const pending = on.filter((s) => s.status === "pending");
              const group = (list: typeof on) => {
                // Same leave type on the same day collapses into one chip ("Liam + Sarah · Annual leave").
                const byType = new Map<string, string[]>();
                for (const s of list) byType.set(s.type, [...(byType.get(s.type) ?? []), s.firstName]);
                return [...byType.entries()];
              };
              return (
                <div key={d} className={cn("min-h-[104px] border-b border-l border-line-soft p-2 first:border-l-0 [&:nth-child(7n+1)]:border-l-0", i % 7 >= 5 && "bg-canvas/60")}>
                  <span className={cn("text-xs", !inMonth ? "text-faint" : d === today ? "font-semibold text-primary" : "text-ink")}>{Number(d.slice(8))}</span>
                  <div className="mt-1.5 grid gap-1">
                    {group(approved).map(([type, names]) => (
                      <span key={`a${type}`} className="rounded-md bg-pale px-2 py-1 text-[11px] leading-4 text-navy">
                        {names.join(" + ")} · {type}
                      </span>
                    ))}
                    {group(pending).map(([type, names]) => (
                      <span key={`p${type}`} className="rounded-md border border-dashed border-warning/50 bg-warning-soft px-2 py-1 text-[11px] leading-4 text-warning">
                        {names.join(" + ")} · {type} · Pending
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Card>
      <p className="mt-3 flex flex-wrap gap-5 text-[11px] text-subtle">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-pale" /> Approved
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm border border-dashed border-warning/50 bg-warning-soft" /> Pending
        </span>
        <span className="flex-1" />
        Approved leave also appears in the weekly roster.
      </p>
    </>
  );
}
