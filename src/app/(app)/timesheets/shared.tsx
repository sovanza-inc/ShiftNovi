import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Badge, cn, type Tone } from "@/components/ui";
import type { TimesheetStatus } from "@/lib/timesheets";

export const fmtH = (n: number) => `${n.toFixed(1)} h`;
export const fmtVar = (n: number) => (Math.abs(n) < 0.05 ? "0.0 h" : `${n > 0 ? "+" : "−"}${Math.abs(n).toFixed(1)} h`);

const statusMap: Record<TimesheetStatus, [Tone, string]> = {
  locked: ["info", "Locked"],
  approved: ["success", "Approved"],
  exceptions: ["danger", "Exceptions"],
  needs_review: ["warning", "Needs review"],
  in_progress: ["neutral", "In progress"],
};
export function StatusBadge({ status }: { status: TimesheetStatus }) {
  const [tone, label] = statusMap[status];
  return <Badge tone={tone}>{label}</Badge>;
}

/** "‹ 26 Oct – 8 Nov 2026 ›" pay-period switcher. */
export function PeriodNav({ label, prev, next, href }: { label: string; prev: string | null; next: string | null; href: (period: string) => string }) {
  const arrow = "flex size-6 items-center justify-center rounded-md text-subtle hover:bg-white hover:text-ink";
  return (
    <span className="inline-flex items-center gap-1">
      {prev ? (
        <Link href={href(prev)} aria-label="Previous pay period" className={arrow}>
          <ChevronLeft className="size-3.5" />
        </Link>
      ) : (
        <span className={cn(arrow, "opacity-30")}>
          <ChevronLeft className="size-3.5" />
        </span>
      )}
      <span className="font-medium text-ink">{label}</span>
      {next ? (
        <Link href={href(next)} aria-label="Next pay period" className={arrow}>
          <ChevronRight className="size-3.5" />
        </Link>
      ) : (
        <span className={cn(arrow, "opacity-30")}>
          <ChevronRight className="size-3.5" />
        </span>
      )}
    </span>
  );
}

export const shortDate = (d: Date) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "Australia/Sydney" }).format(d);
