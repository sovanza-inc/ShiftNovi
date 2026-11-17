import type { Role } from "@/lib/auth/session";

export type NavItem = { href: string; label: string; icon: string; count?: "exceptions" | "leave" };
export type NavGroup = { label: string; items: NavItem[] };

// Matches Figma "V3 / Sidebar / Manager" and "/ Admin".
const operations: NavGroup = {
  label: "Operations",
  items: [
    { href: "/dashboard", label: "Dashboard", icon: "house" },
    { href: "/roster", label: "Roster", icon: "calendar" },
    { href: "/timesheets", label: "Timesheets", icon: "clock" },
    { href: "/exceptions", label: "Exceptions", icon: "alert", count: "exceptions" },
    { href: "/leave", label: "Leave", icon: "calendar-check", count: "leave" },
  ],
};
const insights: NavGroup = {
  label: "Insights",
  items: [
    { href: "/reports", label: "Reports", icon: "chart" },
    { href: "/assistant", label: "AI Assistant", icon: "sparkles" },
  ],
};
const managerAdmin: NavGroup = { label: "Admin", items: [{ href: "/settings", label: "Settings", icon: "settings" }] };
const admin: NavGroup = {
  label: "Admin",
  items: [
    { href: "/employees", label: "Employees", icon: "users" },
    { href: "/sites", label: "Sites & teams", icon: "map-pin" },
    { href: "/integrations", label: "Integrations", icon: "link" },
    { href: "/devices", label: "Devices", icon: "monitor" },
    { href: "/billing", label: "Billing", icon: "receipt" },
    { href: "/privacy", label: "Privacy & location", icon: "shield" },
    { href: "/audit", label: "Audit log", icon: "file" },
    { href: "/settings", label: "Settings", icon: "settings" },
  ],
};
const employee: NavGroup[] = [
  {
    label: "Your workspace",
    items: [
      { href: "/me", label: "Home", icon: "house" },
      { href: "/me/clock", label: "Clock", icon: "clock" },
      { href: "/me/roster", label: "My roster", icon: "calendar" },
      { href: "/me/open-shifts", label: "Open shifts", icon: "users" },
      { href: "/me/timesheets", label: "My timesheets", icon: "scan" },
      { href: "/me/leave", label: "Leave", icon: "calendar-check" },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/me/forms", label: "Starter forms", icon: "file" },
      { href: "/me/profile", label: "Profile & privacy", icon: "user" },
      { href: "/me/help", label: "Help assistant", icon: "sparkles" },
    ],
  },
];

export function navFor(role: Role): NavGroup[] {
  if (role === "employee") return employee;
  if (role === "manager") return [operations, insights, managerAdmin];
  return [operations, insights, admin];
}

export const platformNav: NavGroup[] = [
  {
    label: "Platform",
    items: [
      { href: "/platform", label: "Tenants", icon: "building" },
      { href: "/platform/plans", label: "Plans", icon: "receipt" },
      { href: "/platform/usage", label: "Platform usage", icon: "chart" },
      { href: "/platform/devices", label: "Device fleet", icon: "monitor" },
      { href: "/platform/support", label: "Support sessions", icon: "shield" },
    ],
  },
];

/** Breadcrumb for the top bar: "Admin / Employees" for admin pages, else the section (plus site). */
export function breadcrumb(pathname: string): { section: string; page?: string } {
  const groups = [operations, insights, admin, ...employee, ...platformNav];
  const extra = [
    { group: "Operations", href: "/attendance", label: "Attendance" },
    { group: "Operations", href: "/notifications", label: "Notifications" },
    { group: "Account", href: "/me/notifications", label: "Notifications" },
  ];
  const all = [...groups.flatMap((g) => g.items.map((i) => ({ group: g.label, href: i.href, label: i.label }))), ...extra];
  const match = all.filter((i) => pathname === i.href || pathname.startsWith(i.href + "/")).sort((a, b) => b.href.length - a.href.length)[0];
  if (!match) return { section: "ShiftNovi" };
  if (match.group === "Admin" || match.group === "Platform") return { section: match.group, page: match.label };
  if (match.group === "Your workspace" || match.group === "Account") return { section: "Employee", page: match.label };
  return { section: match.label };
}
