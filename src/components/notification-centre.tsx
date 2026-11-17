import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { BellOff, CalendarCheck, CalendarDays, ChartNoAxesCombined, CreditCard, Download, ShieldAlert, UserRound, WifiOff, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { markAllRead, openNotification } from "@/app/(app)/notifications/actions";
import { withTenant } from "@/db";
import { notifications } from "@/db/schema";
import { fmtAgo } from "@/lib/format";
import { Badge, buttonClass, Card, cn, EmptyState, PageHeader, type Tone } from "./ui";

type Kind = (typeof notifications.kind.enumValues)[number];
const kinds: Record<Kind, { label: string; tone: Tone; icon: LucideIcon }> = {
  security: { label: "Security", tone: "danger", icon: ShieldAlert },
  device: { label: "Device", tone: "warning", icon: WifiOff },
  approval: { label: "Approval", tone: "info", icon: CalendarCheck },
  roster: { label: "Roster", tone: "neutral", icon: CalendarDays },
  payroll: { label: "Payroll", tone: "warning", icon: Download },
  report: { label: "Report", tone: "success", icon: ChartNoAxesCombined },
  billing: { label: "Billing", tone: "warning", icon: CreditCard },
  account: { label: "Account", tone: "neutral", icon: UserRound },
};
const filters: { key: string; label: string; kinds?: Kind[]; staff?: boolean }[] = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "approvals", label: "Approvals", kinds: ["approval"] },
  { key: "roster", label: "Roster", kinds: ["roster"] },
  { key: "devices", label: "Devices & security", kinds: ["device", "security"], staff: true },
  { key: "billing", label: "Billing & payroll", kinds: ["billing", "payroll", "report"], staff: true },
];

/** Figma N1: the signed-in user's notifications, newest first. Used on the staff and employee routes. */
export async function NotificationCentre({ base, tenantId, userId, staff, filter }: { base: string; tenantId: string; userId: string; staff: boolean; filter: string }) {
  const f = filters.find((x) => x.key === filter) ?? filters[0];
  const [rows, unread] = await withTenant(tenantId, async (tx) => {
    const list = await tx
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, userId), f.key === "unread" ? isNull(notifications.readAt) : undefined, f.kinds ? inArray(notifications.kind, f.kinds) : undefined))
      .orderBy(desc(notifications.createdAt))
      .limit(100);
    const u = await tx
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    return [list, u.length] as const;
  });

  return (
    <>
      <PageHeader
        title="Notifications"
        meta="Approvals, roster changes, attendance and system activity."
        actions={
          <>
            <Link href={`${base}/preferences`} className={buttonClass.secondary}>
              Preferences
            </Link>
            <form action={markAllRead.bind(null, base)}>
              <button className={buttonClass.secondary} disabled={!unread}>
                Mark all as read
              </button>
            </form>
          </>
        }
      />
      <nav className="mb-4 flex flex-wrap gap-2 text-xs" aria-label="Filter notifications">
        {filters
          .filter((x) => staff || !x.staff)
          .map((x) => (
            <Link key={x.key} href={x.key === "all" ? base : `${base}?filter=${x.key}`} className={cn("rounded-md border px-3 py-1.5", f.key === x.key ? "border-pale bg-pale font-medium text-navy" : "border-line bg-white text-ink hover:bg-canvas")}>
              {x.label}
              {x.key === "unread" && unread > 0 && <span className="ml-1.5">{unread}</span>}
            </Link>
          ))}
      </nav>
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={<BellOff className="size-5" />} title={f.key === "unread" ? "All caught up" : "No notifications"} detail="New approvals, roster changes and alerts appear here." />
        ) : (
          <ul>
            {rows.map((n) => {
              const k = kinds[n.kind];
              const Icon = k.icon;
              return (
                <li key={n.id} className="border-b border-line-soft last:border-0">
                  <form action={openNotification.bind(null, n.id)}>
                    <button className={cn("flex w-full items-start gap-4 px-5 py-4 text-left hover:bg-canvas/60", !n.readAt && "bg-pale/30")}>
                      <Icon className={cn("mt-0.5 size-5 shrink-0", n.kind === "security" ? "text-danger" : "text-subtle")} strokeWidth={1.75} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                          {!n.readAt && <span className="size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                          {n.title}
                        </span>
                        {n.detail && <span className="mt-0.5 block text-xs text-subtle">{n.detail}</span>}
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1.5">
                        <Badge tone={k.tone}>{k.label}</Badge>
                        <span className="text-[11px] text-faint">{fmtAgo(n.createdAt)}</span>
                      </span>
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
