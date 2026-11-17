import Link from "next/link";
import { cn } from "./utils";

export type PillTab = { href: string; label: React.ReactNode; active: boolean; count?: number };

/** Row of pill links used for filters and sub-pages (All sites / Head Office / …). */
export function PillTabs({ items, label, className }: { items: PillTab[]; label: string; className?: string }) {
  return (
    <nav aria-label={label} className={cn("mb-4 flex flex-wrap gap-2 text-xs", className)}>
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={cn("rounded-md border px-3 py-1.5", t.active ? "border-pale bg-pale font-medium text-navy" : "border-line bg-white text-ink hover:bg-canvas")}
        >
          {t.label}
          {!!t.count && <span className="ml-1.5">{t.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

/** Two-option switch inside a card header ("All punches / Exceptions"). */
export function SegmentedLinks({ items }: { items: PillTab[] }) {
  return (
    <nav className="flex rounded-md border border-line p-0.5 text-xs">
      {items.map((t) => (
        <Link key={t.href} href={t.href} className={cn("rounded px-3 py-1", t.active ? "bg-pale font-medium text-navy" : "text-subtle hover:text-ink")}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
