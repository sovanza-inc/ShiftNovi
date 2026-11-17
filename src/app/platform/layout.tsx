import { Suspense } from "react";
import { AppFrame } from "@/components/shell/app-frame";
import { ShellFallback } from "@/components/shell/shell-fallback";
import { UserFooter } from "@/components/shell/user-footer";
import { platformNav } from "@/lib/nav";
import { requireSuperAdmin } from "@/lib/auth/session";

// Every page here depends on who is signed in, so navigations block on the server by design.
export const instant = false;

export default function PlatformLayout({ children }: LayoutProps<"/platform">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  const { user } = await requireSuperAdmin();
  return (
    <AppFrame
      sidebar={{
        groups: platformNav,
        workspace: { name: "ShiftNovi", subtitle: "Platform administration" },
        footer: <UserFooter name={user.name} subtitle="Super Admin" />,
      }}
      topBar={{ showFilters: false, bellHref: "/platform" }}
    >
      {children}
    </AppFrame>
  );
}
