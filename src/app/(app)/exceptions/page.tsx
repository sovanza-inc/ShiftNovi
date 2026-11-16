import { CircleCheck, Clock3, MapPinOff, ShieldAlert, UserX, WifiOff, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, cn, EmptyState, PageHeader } from "@/components/ui";
import { fmtAgo } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { type ExceptionItem, getOverview } from "@/lib/workforce";

export const metadata = { title: "Exceptions" };

const kinds: Record<ExceptionItem["kind"], { label: string; icon: LucideIcon; action: string }> = {
  missing_out: { label: "Missing punch", icon: Clock3, action: "Add punch" },
  weak_verification: { label: "Verification", icon: ShieldAlert, action: "Review" },
  unmapped: { label: "Terminal user", icon: UserX, action: "Link employee" },
  outside_site: { label: "Location", icon: MapPinOff, action: "Review" },
  terminal_offline: { label: "Terminal", icon: WifiOff, action: "View terminal" },
};

export default async function ExceptionsPage({ searchParams }: PageProps<"/exceptions">) {
  const { active } = await requireRole("manager");
  const sp = await searchParams;
  const siteId = typeof sp.site === "string" && /^[0-9a-f-]{36}$/.test(sp.site) ? sp.site : undefined;
  const filter = typeof sp.kind === "string" && sp.kind in kinds ? (sp.kind as ExceptionItem["kind"]) : null;
  const o = await getOverview(active.tenantId, siteId);
  const rows = filter ? o.exceptions.filter((e) => e.kind === filter) : o.exceptions;
  const count = (k: ExceptionItem["kind"]) => o.exceptions.filter((e) => e.kind === k).length;

  return (
    <>
      <PageHeader title="Punch exceptions" meta="Resolve attendance evidence before approving timesheets." />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {(["missing_out", "weak_verification", "unmapped", "terminal_offline"] as const).map((k) => {
          const Icon = kinds[k].icon;
          return (
            <Card key={k} className="flex flex-col gap-1 p-5">
              <span className="flex items-center text-xs text-subtle">
                {kinds[k].label}
                <span className="flex-1" />
                <Icon className="size-5" strokeWidth={1.75} />
              </span>
              <span className="text-[30px] leading-[38px] font-semibold tracking-[-0.7px] text-ink">{count(k)}</span>
            </Card>
          );
        })}
      </div>

      <nav className="mt-6 flex flex-wrap gap-2 text-xs">
        <Link href="/exceptions" className={cn("rounded-md border px-3 py-1.5", !filter ? "border-pale bg-pale font-medium text-navy" : "border-line bg-white text-ink")}>
          All {o.exceptions.length}
        </Link>
        {(Object.keys(kinds) as ExceptionItem["kind"][]).map((k) => (
          <Link key={k} href={`/exceptions?kind=${k}`} className={cn("rounded-md border px-3 py-1.5", filter === k ? "border-pale bg-pale font-medium text-navy" : "border-line bg-white text-ink")}>
            {kinds[k].label}
          </Link>
        ))}
      </nav>

      <Card className="mt-4 overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={<CircleCheck className="size-5" />} title="All clear" detail="No exceptions need review. New ones appear here as punches arrive." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                  <th className="h-6 px-4 font-medium">Exception</th>
                  <th className="px-3 font-medium">Evidence</th>
                  <th className="px-3 font-medium">When</th>
                  <th className="px-3 font-medium">Source</th>
                  <th className="px-4 font-medium" />
                </tr>
              </thead>
              <tbody>
                {rows.map((e, i) => {
                  const k = kinds[e.kind];
                  const Icon = k.icon;
                  const href = e.kind === "terminal_offline" || e.kind === "unmapped" ? (active.role === "admin" ? "/devices" : "/attendance") : "/timesheets";
                  return (
                    <tr key={i} className="border-b border-line-soft">
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-3">
                          <span className="flex size-7 items-center justify-center rounded-md bg-canvas text-subtle">
                            <Icon className="size-4" strokeWidth={1.75} />
                          </span>
                          <span className="text-[13px] font-medium whitespace-nowrap text-ink">{e.title}</span>
                        </span>
                      </td>
                      <td className="min-w-64 px-3 text-subtle">{e.detail}</td>
                      <td className="px-3 whitespace-nowrap text-subtle">{fmtAgo(e.at)}</td>
                      <td className="px-3">
                        <Badge tone="neutral">Rule</Badge>
                      </td>
                      <td className="px-4 text-right">
                        <Link href={href} className={cn(buttonClass.secondary, "h-8 px-3 text-xs whitespace-nowrap")}>
                          {k.action}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
