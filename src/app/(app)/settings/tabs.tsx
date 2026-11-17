import { PillTabs } from "@/components/ui";

const tabs = [
  { href: "/settings", label: "Organisation", adminOnly: false },
  { href: "/settings/rules", label: "Timesheet rules", adminOnly: false },
  { href: "/settings/users", label: "Users & roles", adminOnly: true },
  { href: "/settings/leave-types", label: "Leave types", adminOnly: true },
];

/** Tabs across the settings pages. Managers see the read-only pages; admins see and change everything. */
export function SettingsTabs({ current, role }: { current: string; role: string }) {
  return <PillTabs label="Settings" className="mb-5" items={tabs.filter((t) => role === "admin" || !t.adminOnly).map((t) => ({ href: t.href, label: t.label, active: current === t.href }))} />;
}
