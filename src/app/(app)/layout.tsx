import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppFrame } from "@/components/shell/app-frame";
import { ShellFallback } from "@/components/shell/shell-fallback";
import { UserFooter } from "@/components/shell/user-footer";
import { sequential, withTenant } from "@/db";
import { employees, sites, subscriptions, tenants, users } from "@/db/schema";
import { accountMenu, employeeNav, planOf, staffNav } from "@/lib/nav";
import { unreadConversations } from "@/lib/chat";
import { unreadCount } from "@/lib/notifications";
import { getContext } from "@/lib/auth/session";
import { getOverview } from "@/lib/attendance/workforce";

// Every page here depends on who is signed in, so navigations block on the server by design.
export const instant = false;

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

/** "Acme Cleaning Pty Ltd" -> "Acme Cleaning" for the narrow workspace card. */
const shortName = (name: string) => name.replace(/\s+(Pty\.?\s+Ltd\.?|Ltd\.?|Limited)$/i, "");

const roleTitle = { admin: "Workspace admin", manager: "Workspace manager", employee: "Employee" } as const;

// Reads the session, so it lives inside the Suspense boundary (Cache Components).
async function Shell({ children }: { children: React.ReactNode }) {
  const { user, active } = await getContext();
  // No workspace yet: a sign-up that hasn't chosen a plan.
  if (!active) redirect(user.isSuperAdmin ? "/platform" : "/signup/plan");

  const isStaff = active.role !== "employee";

  if (!isStaff) {
    const [[me], unread, [t], messages] = await withTenant(active.tenantId, (tx) =>
      sequential([
        tx.select({ photoUrl: employees.photoUrl, site: sites.name }).from(employees).leftJoin(sites, eq(sites.id, employees.siteId)).where(eq(employees.userId, user.id)),
        unreadCount(tx, user.id),
        tx.select({ planCode: tenants.planCode }).from(tenants).where(eq(tenants.id, active.tenantId)),
        unreadConversations(tx, user.id),
      ]),
    );
    return (
      <AppFrame
        sidebar={{
          groups: employeeNav(planOf(t?.planCode)),
          counts: { messages },
          workspace: { name: shortName(active.tenantName), subtitle: me?.site ? `${me.site} · Employee` : "Employee" },
          footer: <UserFooter name={user.name} subtitle={me?.site ? `Employee · ${me.site}` : "Employee"} photoUrl={me?.photoUrl ?? user.photoUrl} />,
        }}
        topBar={{ showFilters: false, bellHref: "/me/notifications", unread }}
      >
        {children}
      </AppFrame>
    );
  }

  const [overview, [unread, [t], [u], [sub], messages]] = await Promise.all([
    getOverview(active.tenantId),
    withTenant(active.tenantId, (tx) =>
      sequential([
        unreadCount(tx, user.id),
        tx.select({ planCode: tenants.planCode }).from(tenants).where(eq(tenants.id, active.tenantId)),
        tx.select({ hiddenNav: users.hiddenNav }).from(users).where(eq(users.id, user.id)),
        tx.select({ status: subscriptions.status }).from(subscriptions).where(eq(subscriptions.tenantId, active.tenantId)),
        unreadConversations(tx, user.id),
      ]),
    ),
  ]);
  // Checkout not finished: the workspace opens once the first payment is made.
  if (sub?.status === "pending_payment") redirect(active.role === "admin" ? "/signup/payment" : "/no-access");
  return (
    <AppFrame
      sidebar={{
        groups: staffNav(active.role, planOf(t?.planCode), u?.hiddenNav ?? []),
        customiseHref: "/settings/sidebar",
        workspace: { name: shortName(active.tenantName), subtitle: `All sites · ${active.role === "admin" ? "Admin" : "Manager"}` },
        counts: { exceptions: overview.exceptions.length, leave: overview.pendingLeave, messages },
        footer: <UserFooter name={user.name} subtitle={roleTitle[active.role]} photoUrl={user.photoUrl} />,
      }}
      topBar={{ periodLabel: overview.period.label, sites: overview.sites, bellHref: "/notifications", unread, account: { name: user.name, photoUrl: user.photoUrl, items: accountMenu(active.role) } }}
    >
      {children}
    </AppFrame>
  );
}
