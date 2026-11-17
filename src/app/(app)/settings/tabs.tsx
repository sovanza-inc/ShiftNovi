import Link from "next/link";
import { cn } from "@/components/ui";

const all = [
  { href: "/settings", label: "Organisation", admin: false },
  { href: "/settings/rules", label: "Timesheet rules", admin: false },
  { href: "/settings/users", label: "Users & roles", admin: true },
  { href: "/settings/leave-types", label: "Leave types", admin: true },
];

/** Tabs across the settings pages. Managers see the read-only pages; admins see and change everything. */
export function SettingsTabs({ current, role }: { current: string; role: string }) {
  return (
    <nav className="mb-5 flex flex-wrap gap-2 text-xs" aria-label="Settings">
      {all
        .filter((t) => role === "admin" || !t.admin)
        .map((t) => (
          <Link key={t.href} href={t.href} className={cn("rounded-md border px-3 py-1.5", current === t.href ? "border-pale bg-pale font-medium text-navy" : "border-line bg-white text-ink hover:bg-canvas")}>
            {t.label}
          </Link>
        ))}
    </nav>
  );
}

export const field = "h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/15 disabled:bg-canvas disabled:text-subtle";
