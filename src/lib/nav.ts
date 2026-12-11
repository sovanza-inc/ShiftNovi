import type { Role } from "@/lib/auth/session";

export type NavItem = { key: string; href: string; label: string; icon: string; count?: "exceptions" | "leave" | "messages"; optional?: boolean };
export type NavGroup = { label: string; items: NavItem[] };

/** Plans from the lead's spec (Dec 2026). Older workspaces on "growth" behave like ZKTeco + Mobile. */
export type PlanCode = "nfc" | "mobile" | "zkteco";
export const planOf = (code: string | null | undefined): PlanCode => (code === "nfc" || code === "mobile" ? code : "zkteco");
export const PLAN_LABEL: Record<PlanCode, string> = { nfc: "NFC Clock-In", mobile: "Mobile Apps", zkteco: "ZKTeco + Mobile Apps" };

type Module = NavItem & {
  group: "" | "Workforce" | "Operations" | "Admin" | "Insights";
  /** Plans that include it (all when omitted). */
  plans?: PlanCode[];
  /** Built and usable. Modules still to be built stay hidden rather than showing empty pages. */
  built: boolean;
  /** Lowest role that can open it. */
  role: "manager" | "admin";
};

// Sidebar order from the spec (1.14). Hidden: anything not in the plan, not built yet, above the user's role, or hidden by them.
const MODULES: Module[] = [
  { key: "dashboard", group: "", href: "/dashboard", label: "Dashboard", icon: "house", built: true, role: "manager" },
  { key: "people", group: "Workforce", href: "/people", label: "People", icon: "users", built: true, role: "manager", optional: true },
  { key: "roster", group: "Workforce", href: "/roster", label: "Roster", icon: "calendar", built: true, role: "manager", optional: true },
  { key: "timesheets", group: "Workforce", href: "/timesheets", label: "Timesheets", icon: "clock", count: "exceptions", built: true, role: "manager", optional: true },
  { key: "leave", group: "Workforce", href: "/leave", label: "Leave", icon: "calendar-check", count: "leave", built: true, role: "manager", optional: true },
  { key: "payroll", group: "Workforce", href: "/payroll", label: "Payroll", icon: "receipt", built: true, role: "admin", optional: true },
  { key: "production", group: "Workforce", href: "/production", label: "Production", icon: "factory", plans: ["mobile", "zkteco"], built: true, role: "manager", optional: true },
  { key: "expenses", group: "Workforce", href: "/expenses", label: "Expenses", icon: "receipt", plans: ["mobile", "zkteco"], built: true, role: "manager", optional: true },
  { key: "mileage", group: "Workforce", href: "/mileage", label: "Mileage", icon: "map-pin", plans: ["mobile", "zkteco"], built: true, role: "manager", optional: true },
  { key: "sites", group: "Operations", href: "/sites", label: "Sites", icon: "map-pin", built: true, role: "admin", optional: true },
  { key: "devices", group: "Operations", href: "/devices", label: "Devices", icon: "monitor", plans: ["zkteco"], built: true, role: "admin", optional: true },
  { key: "mobile-apps", group: "Operations", href: "/mobile-apps", label: "Mobile Apps", icon: "scan", plans: ["mobile", "zkteco"], built: true, role: "admin", optional: true },
  { key: "nfc-tags", group: "Operations", href: "/nfc-tags", label: "NFC Tags", icon: "cpu", plans: ["nfc"], built: false, role: "admin", optional: true },
  { key: "visitors", group: "Operations", href: "/visitors", label: "Visitors", icon: "user", plans: ["zkteco"], built: true, role: "manager", optional: true },
  { key: "messaging", group: "Admin", href: "/messaging", label: "Messaging", icon: "message", count: "messages", plans: ["mobile", "zkteco"], built: true, role: "manager", optional: true },
  { key: "tasks", group: "Admin", href: "/tasks", label: "Tasks", icon: "tasks", plans: ["mobile", "zkteco"], built: true, role: "manager", optional: true },
  { key: "forms", group: "Admin", href: "/forms", label: "Forms", icon: "file", plans: ["mobile", "zkteco"], built: true, role: "manager", optional: true },
  { key: "reports", group: "Insights", href: "/reports", label: "Reports", icon: "chart", built: true, role: "manager", optional: true },
  { key: "novi-ai", group: "Insights", href: "/assistant", label: "Novi AI", icon: "sparkles", built: true, role: "manager", optional: true },
];

/** Modules a workspace can see before personal hiding: in its plan, built, and allowed for the role. */
export function availableModules(role: Role, plan: PlanCode) {
  return MODULES.filter((m) => m.built && (!m.plans || m.plans.includes(plan)) && (m.role === "manager" || role === "admin"));
}

/** Whether a plan includes a built module (e.g. Forms → the "Documents & Forms" profile tab). */
export const planHas = (plan: PlanCode, key: string) => MODULES.some((m) => m.key === key && m.built && (!m.plans || m.plans.includes(plan)));

/** Staff sidebar grouped as in the spec, minus shortcuts the user hid (Customise Sidebar). Empty groups are dropped. */
export function staffNav(role: Role, plan: PlanCode, hidden: string[] = []): NavGroup[] {
  const mods = availableModules(role, plan).filter((m) => !hidden.includes(m.key));
  const groups: NavGroup[] = [];
  for (const m of mods) {
    let g = groups.find((x) => x.label === m.group);
    if (!g) groups.push((g = { label: m.group, items: [] }));
    g.items.push(m);
  }
  return groups;
}

/** Top-right account menu (spec 1.14 / NFC §12): Billing, Users, Integrations, Settings — Settings last. */
export function accountMenu(role: Role) {
  if (role !== "admin") return [{ href: "/settings", label: "Settings" }];
  return [
    { href: "/billing", label: "Billing" },
    { href: "/settings/users", label: "Users" },
    { href: "/integrations", label: "Integrations" },
    { href: "/settings", label: "Settings" },
  ];
}

const employee: NavGroup[] = [
  {
    label: "Your workspace",
    items: [
      { key: "me", href: "/me", label: "Home", icon: "house" },
      { key: "clock", href: "/me/clock", label: "Clock", icon: "clock" },
      { key: "my-roster", href: "/me/roster", label: "My roster", icon: "calendar" },
      { key: "open-shifts", href: "/me/open-shifts", label: "Open shifts", icon: "users" },
      { key: "my-timesheets", href: "/me/timesheets", label: "My timesheets", icon: "scan" },
      { key: "my-leave", href: "/me/leave", label: "Leave", icon: "calendar-check" },
    ],
  },
  {
    label: "Account",
    items: [
      { key: "my-documents", href: "/me/documents", label: "My documents", icon: "file" },
      { key: "forms", href: "/me/forms", label: "My forms", icon: "file" },
      { key: "expenses", href: "/me/expenses", label: "My expenses", icon: "receipt" },
      { key: "mileage", href: "/me/mileage", label: "My mileage", icon: "map-pin" },
      { key: "production", href: "/me/production", label: "My production", icon: "factory" },
      { key: "tasks", href: "/me/tasks", label: "My tasks", icon: "tasks" },
      { key: "messaging", href: "/me/messages", label: "Messages", icon: "message", count: "messages" },
      { key: "profile", href: "/me/profile", label: "Profile & privacy", icon: "user" },
      { key: "help", href: "/me/help", label: "Help assistant", icon: "sparkles" },
    ],
  },
];

/** Staff (/me) sidebar. Links to modules outside the workspace's plan are left out (e.g. My forms on the NFC plan). */
export const employeeNav = (plan: PlanCode): NavGroup[] => employee.map((g) => ({ ...g, items: g.items.filter((i) => (i.key !== "forms" || planHas(plan, "forms")) && (i.key !== "expenses" || planHas(plan, "expenses")) && (i.key !== "mileage" || planHas(plan, "mileage")) && (i.key !== "tasks" || planHas(plan, "tasks")) && (i.key !== "production" || planHas(plan, "production")) && (i.key !== "messaging" || planHas(plan, "messaging"))) }));

export const platformNav: NavGroup[] = [
  {
    label: "Platform",
    items: [
      { key: "tenants", href: "/platform", label: "Tenants", icon: "building" },
      { key: "plans", href: "/platform/plans", label: "Plans", icon: "receipt" },
      { key: "usage", href: "/platform/usage", label: "Platform usage", icon: "chart" },
      { key: "fleet", href: "/platform/devices", label: "Device fleet", icon: "monitor" },
      { key: "support", href: "/platform/support", label: "Support sessions", icon: "shield" },
    ],
  },
];

// Pages reached from the account menu, settings tabs or inside other pages, for the breadcrumb.
const EXTRA: { group: string; href: string; label: string }[] = [
  { group: "Workforce", href: "/exceptions", label: "Exceptions" },
  { group: "Workforce", href: "/attendance", label: "Attendance" },
  { group: "Workforce", href: "/employees", label: "People" },
  { group: "Account", href: "/notifications", label: "Notifications" },
  { group: "Account", href: "/billing", label: "Billing" },
  { group: "Account", href: "/integrations", label: "Integrations" },
  { group: "Account", href: "/settings", label: "Settings" },
  { group: "Account", href: "/settings/users", label: "Users" },
  { group: "Account", href: "/privacy", label: "Privacy & location" },
  { group: "Account", href: "/audit", label: "Audit log" },
  { group: "Employee", href: "/me/notifications", label: "Notifications" },
];

/** Breadcrumb for the top bar: "Workforce / People", "Account / Billing", "Employee / Leave". */
export function breadcrumb(pathname: string): { section: string; page?: string } {
  const all = [
    ...MODULES.map((m) => ({ group: m.group || m.label, href: m.href, label: m.label })),
    ...employee.flatMap((g) => g.items.map((i) => ({ group: "Employee", href: i.href, label: i.label }))),
    ...platformNav.flatMap((g) => g.items.map((i) => ({ group: "Platform", href: i.href, label: i.label }))),
    ...EXTRA,
  ];
  const match = all.filter((i) => pathname === i.href || pathname.startsWith(i.href + "/")).sort((a, b) => b.href.length - a.href.length)[0];
  if (!match) return { section: "ShiftNovi" };
  if (match.group === match.label) return { section: match.label };
  return { section: match.group, page: match.label };
}

/** Shortcuts a user may hide in Customise Sidebar (Dashboard always stays). */
export function customisable(role: Role, plan: PlanCode) {
  return availableModules(role, plan).filter((m) => m.optional);
}
