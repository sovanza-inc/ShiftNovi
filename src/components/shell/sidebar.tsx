"use client";

import {
  ArrowRight,
  Building2,
  CalendarCheck,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  CircleHelp,
  Clock3,
  Cpu,
  ClipboardCheck,
  Factory,
  FileText,
  MessageSquare,
  House,
  Link2,
  MapPin,
  Monitor,
  ShieldCheck,
  Receipt,
  ScanFace,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  TriangleAlert,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavGroup } from "@/lib/nav";
import { cn } from "@/components/ui";

const icons: Record<string, LucideIcon> = {
  house: House,
  calendar: CalendarDays,
  clock: Clock3,
  alert: TriangleAlert,
  "calendar-check": CalendarCheck,
  chart: ChartNoAxesCombined,
  sparkles: Sparkles,
  settings: Settings2,
  users: Users,
  building: Building2,
  cpu: Cpu,
  scan: ScanFace,
  user: User,
  receipt: Receipt,
  "map-pin": MapPin,
  link: Link2,
  monitor: Monitor,
  shield: ShieldCheck,
  file: FileText,
  tasks: ClipboardCheck,
  message: MessageSquare,
  factory: Factory,
};

export type SidebarProps = {
  groups: NavGroup[];
  workspace: { name: string; subtitle: string };
  counts?: { exceptions?: number; leave?: number; messages?: number };
  footer: React.ReactNode;
  /** "Customise Sidebar" link, fixed under the groups (staff only). */
  customiseHref?: string;
  onNavigate?: () => void;
};

/** Navy navigation (Figma "V3 / Sidebar"): workspace card, grouped links with counts, help card, account. */
export function Sidebar({ groups, workspace, counts = {}, footer, customiseHref, onNavigate }: SidebarProps) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || (href !== "/me" && href !== "/platform" && pathname.startsWith(href + "/"));

  return (
    <div className="flex h-full [scrollbar-width:thin] [scrollbar-color:rgb(255_255_255/0.15)_transparent] flex-col overflow-y-auto px-4 pt-5 pb-4 text-white">
      <div className="flex h-[60px] shrink-0 items-center gap-2 rounded-lg bg-side-card p-2.5">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-white text-navy">
          <Building2 className="size-5" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs leading-4 font-semibold">{workspace.name}</span>
          <span className="mt-[3px] block truncate text-[10px] leading-4 text-side-muted">{workspace.subtitle}</span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-side-muted" strokeWidth={1.75} />
      </div>

      <nav className="mt-4">
        {groups.map((g, gi) => (
          <div key={g.label || "top"} className={gi ? "mt-4" : undefined}>
            {g.label && <p className="flex h-6 items-center text-[10px] leading-4 font-medium tracking-[1px] text-side-label uppercase">{g.label}</p>}
            {g.items.map((item) => {
              const Icon = icons[item.icon] ?? House;
              const active = isActive(item.href);
              const count = item.count ? counts[item.count] : undefined;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-10 items-center gap-3 rounded-[7px] p-2.5 text-[13px] leading-5",
                    active ? "bg-side-active font-semibold text-white" : "text-side-text hover:bg-white/5 hover:text-white",
                  )}
                >
                  <Icon className={cn("size-5 shrink-0", active ? "text-white" : "text-side-text")} strokeWidth={1.75} />
                  <span className="flex-1">{item.label}</span>
                  {count ? (
                    <span
                      className={cn(
                        "flex h-5 min-w-6 items-center justify-center rounded-[5px] px-1 text-[10px] leading-4 font-semibold",
                        item.count === "exceptions" ? "bg-side-alert text-side-alert-text" : "bg-side-count text-side-text",
                      )}
                    >
                      {count}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        ))}
        {customiseHref && (
          <Link
            href={customiseHref}
            onClick={onNavigate}
            className={cn(
              "mt-4 flex h-9 items-center gap-3 rounded-[7px] px-2.5 text-[12px] text-side-muted hover:bg-white/5 hover:text-white",
              isActive(customiseHref) && "bg-side-active text-white",
            )}
          >
            <SlidersHorizontal className="size-4 shrink-0" strokeWidth={1.75} />
            Customise Sidebar
          </Link>
        )}
      </nav>

      <div className="min-h-6 flex-1" />

      <div className="flex shrink-0 flex-col gap-2.5 rounded-lg bg-side-card p-3">
        <p className="flex h-6 items-center gap-2 text-xs leading-4 font-medium">
          <CircleHelp className="size-5" strokeWidth={1.75} /> Need a hand?
        </p>
        <p className="text-[11px] leading-4 text-side-muted">Find answers and support for your workspace.</p>
        <Link href="/assistant" onClick={onNavigate} className="flex h-7 items-center gap-1.5 text-[11px] leading-4 font-medium">
          Help &amp; support <span className="flex-1" /> <ArrowRight className="size-5" strokeWidth={1.75} />
        </Link>
      </div>

      <div className="my-4 h-px shrink-0 bg-side-divider" />
      {footer}
    </div>
  );
}
