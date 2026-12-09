import { PillTabs } from "@/components/ui";

const tabs = [
  { href: "/settings", label: "Organisation", adminOnly: false },
  { href: "/settings/rules", label: "Timesheet rules", adminOnly: false },
  { href: "/settings/users", label: "Users & roles", adminOnly: true },
  { href: "/settings/leave-types", label: "Leave types", adminOnly: true },
  { href: "/settings/documents", label: "Documents", adminOnly: true },
  { href: "/settings/holidays", label: "Public holidays", adminOnly: true },
  { href: "/settings/expenses", label: "Expenses", adminOnly: true },
  { href: "/settings/mileage", label: "Mileage", adminOnly: true },
  { href: "/settings/production", label: "Production", adminOnly: true },
  { href: "/settings/messaging", label: "Messaging", adminOnly: true },
  { href: "/settings/payroll", label: "Payroll mapping", adminOnly: true },
  { href: "/settings/security", label: "Security", adminOnly: true },
  { href: "/privacy", label: "Privacy & location", adminOnly: true },
  { href: "/audit", label: "Audit log", adminOnly: true },
  { href: "/settings/sidebar", label: "Sidebar", adminOnly: false },
];

/** Tabs across the settings pages. Managers see the read-only pages; admins see and change everything. */
export function SettingsTabs({ current, role }: { current: string; role: string }) {
  return <PillTabs label="Settings" className="mb-5" items={tabs.filter((t) => role === "admin" || !t.adminOnly).map((t) => ({ href: t.href, label: t.label, active: current === t.href }))} />;
}
